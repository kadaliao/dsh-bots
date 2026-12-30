#!/usr/bin/env python3
"""How many people use Bots, from public numbers, kept day by day because the sources forget them.

    usage-stats.py snapshot   save today's numbers (run daily)
    usage-stats.py report     what the saved numbers say (the default)

npm tells downloads per version for the last 7 days only, and GitHub its traffic for 14. Everything saved is a total:
npm, npmmirror, jsDelivr (the headcount files, see lib/headcount.mjs) and GitHub (needs `gh`, signed in as an owner).
Files go to $BOTS_STATS_DIR, default ~/.local/share/dsh-bots-stats, one a day. Python 3.9, no dependencies.
"""
import datetime as dt
import json
import os
import pathlib
import shutil
import statistics
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

PACKAGE = '@kadaliao/dsh-bots'
REPO = 'kadaliao/dsh-bots'
DIR = pathlib.Path(os.environ.get('BOTS_STATS_DIR') or pathlib.Path.home() / '.local/share/dsh-bots-stats')
PERIODS = ('day', 'week', 'month')
JSDELIVR = f'https://data.jsdelivr.com/v1/stats/packages/npm/{PACKAGE}'
UTC = dt.timezone.utc


def get(url):
    for attempt in (1, 2, 3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'curl/8'}), timeout=30) as res:
                return json.load(res)
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == 3:
                raise
        except OSError:
            if attempt == 3:
                raise


def gh(path):
    exe = shutil.which('gh') or '/opt/homebrew/bin/gh'
    out = subprocess.run([exe, 'api', path], capture_output=True, text=True, timeout=60)
    if out.returncode:
        raise RuntimeError((out.stderr or 'gh failed').strip()[:200])
    return json.loads(out.stdout)


def headcount():
    """{version: {period: {day: downloads}}} of the headcount files, for the versions with downloads this month."""
    versions = [v['version'] for v in get(f'{JSDELIVR}/versions?period=month&limit=100')]

    def one(version):
        found = {}
        for page in (1, 2, 3):
            files = get(f'{JSDELIVR}@{version}/files?period=month&limit=100&page={page}')
            for f in files:
                for p in PERIODS:
                    if f['name'] == f'/headcount/{p}.txt':
                        found[p] = {d: n for d, n in f['hits']['dates'].items() if n}
            if len(files) < 100:
                break
        return version, found

    with ThreadPoolExecutor(4) as pool:
        return {v: found for v, found in pool.map(one, versions) if found}


def npmmirror():
    end = dt.datetime.now(UTC).date()
    data = get(f'https://registry.npmmirror.com/downloads/range/{end - dt.timedelta(days=8)}:{end}/{PACKAGE}')
    return {v: {x['day']: x['downloads'] for x in days} for v, days in data['versions'].items()}


def github():
    repo = gh(f'repos/{REPO}')
    releases = gh(f'repos/{REPO}/releases?per_page=100')
    return {
        'stars': repo['stargazers_count'], 'forks': repo['forks_count'],
        **{k: gh(f'repos/{REPO}/traffic/{k}') for k in ('views', 'clones')},
        'referrers': gh(f'repos/{REPO}/traffic/popular/referrers'),
        'assets': {a['name']: a['download_count'] for r in releases for a in r['assets']},
    }


def snapshot():
    encoded = urllib.parse.quote(PACKAGE, safe='')
    end = dt.datetime.now(UTC).date()
    sources = {
        'npmVersions': lambda: get(f'https://api.npmjs.org/versions/{encoded}/last-week')['downloads'],
        'npmDays': lambda: {x['day']: x['downloads'] for x in get(f'https://api.npmjs.org/downloads/range/{end - dt.timedelta(days=14)}:{end}/{PACKAGE}')['downloads']},
        'published': lambda: {v: at for v, at in get(f'https://registry.npmjs.org/{encoded}')['time'].items() if v not in ('created', 'modified')},
        'npmmirror': npmmirror,
        'headcount': headcount,
        'github': github,
    }
    out, errors = {'at': dt.datetime.now(UTC).isoformat(timespec='seconds')}, {}
    with ThreadPoolExecutor(len(sources)) as pool:
        for name, future in {name: pool.submit(fn) for name, fn in sources.items()}.items():
            try:
                out[name] = future.result()
            except Exception as error:  # one source down must not lose the others
                errors[name] = f'{type(error).__name__}: {error}'[:300]
    if errors:
        out['errors'] = errors
    DIR.mkdir(parents=True, exist_ok=True)
    file = DIR / f'{end}.json'
    if file.exists():  # a second run of a day only adds
        out = {**json.loads(file.read_text()), **out}
        if not errors:
            out.pop('errors', None)
    tmp = file.with_suffix('.tmp')
    tmp.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    tmp.replace(file)
    print(f'{out["at"]} {file} {file.stat().st_size // 1024} KB', *(f'\n  missing {k}: {v}' for k, v in errors.items()))
    return 1 if errors else 0


def totals(snaps):
    """Downloads of the headcount files per UTC day, ISO week and month, the largest number any snapshot saw."""
    seen = {}
    for s in snaps:
        for version, periods in s.get('headcount', {}).items():
            for p, days in periods.items():
                for day, n in days.items():
                    key = (p, version, day)
                    seen[key] = max(n, seen.get(key, 0))
    out = {p: {} for p in PERIODS}
    for (p, _, day), n in seen.items():
        year, week, _ = dt.date.fromisoformat(day).isocalendar()
        label = {'day': day, 'week': f'{year}-W{week:02d}', 'month': day[:7]}[p]
        out[p][label] = out[p].get(label, 0) + n
    return out


def update_estimate(snap):
    """Per version latest for 6 hours or more in the 7 days npm reported: downloads above what every version gets."""
    npm, published = snap.get('npmVersions'), snap.get('published')
    if not npm or not published:
        return None
    mirror = {v: sum(d.values()) for v, d in snap.get('npmmirror', {}).items()}
    at = {v: dt.datetime.fromisoformat(t.replace('Z', '+00:00')) for v, t in published.items()}
    order = sorted(at, key=at.get)
    # npm's week ends a day or two before the snapshot. A version needs a day in it, and its first day too.
    last = dt.datetime.fromisoformat(snap['at']) - dt.timedelta(days=2)
    rows = []
    for v, after in zip(order, order[1:] + [None]):
        if v in npm and last - dt.timedelta(days=5) < at[v] < last - dt.timedelta(days=1):
            hours = ((at[after] if after else last) - at[v]).total_seconds() / 3600
            rows.append((v, hours, npm[v] + mirror.get(v, 0)))
    short = [n for _, hours, n in rows if hours < 1]
    if len(short) < 2:
        return None
    noise = statistics.median(short)
    return noise, [(v, hours, max(0, round(n - noise))) for v, hours, n in rows if hours >= 6]


def report():
    files = sorted(DIR.glob('????-??-??.json'))
    if not files:
        print(f'还没有数据：{DIR}')
        return 1
    snaps = [json.loads(f.read_text()) for f in files]
    now = snaps[-1]
    print(f'数据：{files[0].stem} 到 {files[-1].stem}，共 {len(files)} 天')
    if now.get('errors'):
        print('最近一次没取到：' + '，'.join(now['errors']))
    count = totals(snaps)
    print('\n使用人数（jsDelivr 上的计数文件，最近两天的数字还会变）')
    if any(count.values()):
        for p, name, keep in (('day', '日活', 14), ('week', '周活', 8), ('month', '月活', 12)):
            print(f'  {name}  ' + '  '.join(f'{k} {n}' for k, n in sorted(count[p].items())[-keep:]))
    else:
        print('  还没有：带计数文件的版本还没发布，或者发布不到两天')
    estimate = update_estimate(now)
    print('\n按下载量估算（当最新版满 6 小时的版本，扣掉每个版本都有的机器人下载）')
    if estimate:
        noise, rows = estimate
        print(f'  底噪约 {noise:.0f} 次')
        for v, hours, n in rows:
            print(f'  {v:<8} 当了 {hours:.0f} 小时最新版，约 {n} 台更新')
    else:
        print('  这一周没有足够的短命版本来量底噪')
    g = now.get('github')
    if g:
        print(f'\nGitHub  star {g["stars"]}  fork {g["forks"]}  近 14 天独立访客 {g["views"]["uniques"]}  独立克隆 {g["clones"]["uniques"]}')
    return 0


if __name__ == '__main__':
    command = sys.argv[1] if len(sys.argv) > 1 else 'report'
    if command not in ('snapshot', 'report'):
        sys.exit(__doc__)
    sys.exit(snapshot() if command == 'snapshot' else report())
