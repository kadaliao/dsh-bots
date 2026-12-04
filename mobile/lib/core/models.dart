// What the phone reads of `state` and `activity` (API.md: State, Bot, TeamView, Activity). Parsing is lenient:
// an unknown or missing field reads as empty, never as an error.

String _str(Object? v) => v is String ? v : '';
int _int(Object? v) => v is int ? v : (v is num ? v.toInt() : 0);
Map<String, Object?> _map(Object? v) => v is Map ? v.cast<String, Object?>() : const {};
List<Object?> _list(Object? v) => v is List ? v : const [];

/// What a Session does right now, while a turn runs.
class Activity {
  const Activity({required this.kind, this.tool = '', this.detail = '', this.startedAt = 0, this.steps = 0});

  /// `thinking`, `tool` or `writing`.
  final String kind;
  final String tool;
  final String detail;
  final int startedAt;
  final int steps;

  static Activity? parse(Object? v) {
    final m = _map(v);
    final kind = _str(m['kind']);
    if (kind.isEmpty) return null;
    return Activity(kind: kind, tool: _str(m['tool']), detail: _str(m['detail']), startedAt: _int(m['startedAt']), steps: _int(m['steps']));
  }
}

class BotAvatar {
  const BotAvatar({required this.kind, this.url = '', this.text = '', this.color = ''});

  /// `image` or `initials` (old `emoji` rows read as initials).
  final String kind;

  /// For an image: a path from the root, `/__dsh_bots/avatar/<id>?v=…`.
  final String url;

  /// Up to 2 characters that override the derived initials.
  final String text;

  /// `#rrggbb`.
  final String color;

  bool get isImage => kind == 'image' && url.isNotEmpty;

  static BotAvatar parse(Object? v) {
    final m = _map(v);
    return BotAvatar(kind: _str(m['kind']) == 'image' ? 'image' : 'initials', url: _str(m['url']), text: _str(m['text']), color: _str(m['color']));
  }
}

class Bot {
  const Bot({
    required this.id,
    required this.name,
    required this.handle,
    required this.isDispatcher,
    required this.avatar,
    this.bio = '',
    this.team = '',
    this.lead = false,
    this.status = 'idle',
    this.activity,
    this.avatarPending = false,
    this.asking = 0,
    this.initials = '',
  });

  final String id;
  final String name;
  final String handle;
  final bool isDispatcher;
  final BotAvatar avatar;
  final String bio;

  /// A team id, or empty.
  final String team;
  final bool lead;

  /// `idle`, `running` or `offline`.
  final String status;
  final Activity? activity;
  final bool avatarPending;

  /// Questions waiting in its home.
  final int asking;

  /// The letters of its initials avatar as the panel draws them (Bots 0.24 sends them; empty before).
  final String initials;

  bool get running => status == 'running' || activity != null;

  Bot withLive(LiveBot live) => Bot(
        id: id,
        name: name,
        handle: handle,
        isDispatcher: isDispatcher,
        avatar: avatar,
        bio: bio,
        team: team,
        lead: lead,
        status: live.status,
        activity: live.activity,
        avatarPending: live.avatarPending,
        asking: asking,
        initials: initials,
      );

  static Bot? parse(Object? v) {
    final m = _map(v);
    final id = _str(m['id']);
    if (id.isEmpty) return null;
    final status = _str(m['status']);
    return Bot(
      id: id,
      name: _str(m['name']),
      handle: _str(m['handle']),
      isDispatcher: m['role'] == 'primary',
      avatar: BotAvatar.parse(m['avatar']),
      bio: _str(m['bio']),
      team: _str(m['team']),
      lead: m['lead'] == true,
      status: status.isEmpty ? 'idle' : status,
      activity: Activity.parse(m['activity']),
      avatarPending: m['avatarPending'] == true,
      asking: _int(m['asking']),
      initials: _str(m['initials']),
    );
  }
}

class TeamView {
  const TeamView({required this.id, required this.nameEn, required this.nameZh, this.color = '', this.custom = false});

  final String id;
  final String nameEn;
  final String nameZh;
  final String color;
  final bool custom;

  String name(String lang) {
    final zh = nameZh.isNotEmpty ? nameZh : nameEn;
    final en = nameEn.isNotEmpty ? nameEn : nameZh;
    final n = lang == 'zh' ? zh : en;
    return n.isEmpty ? id : n;
  }

  static TeamView? parse(Object? v) {
    final m = _map(v);
    final id = _str(m['id']);
    if (id.isEmpty) return null;
    final name = _map(m['name']);
    return TeamView(id: id, nameEn: _str(name['en']), nameZh: _str(name['zh']), color: _str(m['color']), custom: m['custom'] == true);
  }
}

/// The part of `state` the phone shows.
class BotsState {
  const BotsState({required this.bots, required this.teams, this.version = 0, this.botsVersion = '', this.asks = 0, this.attention = 0, this.tasksRunning = 0});

  final List<Bot> bots;
  final List<TeamView> teams;

  /// The store's revision.
  final int version;
  final String botsVersion;

  /// Questions and approvals waiting (`state.asks`), and tasks that need a person (`state.attention`).
  final int asks;
  final int attention;

  /// Open tasks whose Session runs now (`state.taskActivity`).
  final int tasksRunning;

  /// Whether anything runs now, so the live part is worth polling.
  bool get busy => tasksRunning > 0 || bots.any((b) => b.running || b.avatarPending);

  static BotsState parse(Object? v) {
    final m = _map(v);
    final bots = _list(m['bots']).map(Bot.parse).whereType<Bot>().toList();
    final primary = _str(m['primaryId']);
    final fixed = [
      for (final b in bots)
        primary.isNotEmpty && b.id == primary && !b.isDispatcher
            ? Bot(id: b.id, name: b.name, handle: b.handle, isDispatcher: true, avatar: b.avatar, bio: b.bio, status: b.status, activity: b.activity, avatarPending: b.avatarPending, asking: b.asking)
            : b,
    ];
    return BotsState(
      bots: fixed,
      teams: _list(m['teams']).map(TeamView.parse).whereType<TeamView>().toList(),
      version: _int(m['version']),
      botsVersion: _str(m['botsVersion']),
      asks: _list(m['asks']).length,
      attention: _list(m['attention']).length,
      tasksRunning: _map(m['taskActivity']).length,
    );
  }

  /// [live] applied over the bots it names.
  BotsState withLive(LiveSnapshot? live) {
    if (live == null) return this;
    return BotsState(
      bots: [for (final b in bots) live.bots[b.id] == null ? b : b.withLive(live.bots[b.id]!)],
      teams: teams,
      version: version,
      botsVersion: botsVersion,
      asks: asks,
      attention: attention,
      tasksRunning: live.tasks.length,
    );
  }
}

class LiveBot {
  const LiveBot({required this.status, this.activity, this.avatarPending = false});

  final String status;
  final Activity? activity;
  final bool avatarPending;

  bool get running => status == 'running' || activity != null;
}

/// `GET activity`: the live part of `state`, cheap to poll.
class LiveSnapshot {
  const LiveSnapshot({required this.bots, required this.tasks});

  final Map<String, LiveBot> bots;

  /// Ids of open tasks whose Session runs now.
  final Set<String> tasks;

  bool get busy => tasks.isNotEmpty || bots.values.any((b) => b.running || b.avatarPending);

  static LiveSnapshot? parse(Object? v) {
    final m = _map(v);
    if (m['bots'] is! Map) return null;
    final bots = <String, LiveBot>{};
    _map(m['bots']).forEach((id, x) {
      final b = _map(x);
      final status = _str(b['status']);
      bots[id] = LiveBot(status: status.isEmpty ? 'idle' : status, activity: Activity.parse(b['activity']), avatarPending: b['avatarPending'] == true);
    });
    return LiveSnapshot(bots: bots, tasks: _map(m['taskActivity']).keys.toSet());
  }

  /// Whether going from [before] to this ends something the full state shows (as the panel checks): a bot started or
  /// stopped, a task stopped running, an avatar finished drawing.
  bool endsSomethingOf(LiveSnapshot before) {
    for (final e in bots.entries) {
      final was = before.bots[e.key];
      if (was == null) continue;
      if ((was.status == 'running') != (e.value.status == 'running')) return true;
      if (was.avatarPending && !e.value.avatarPending) return true;
    }
    return before.tasks.any((id) => !tasks.contains(id));
  }
}

/// `GET mobile/hello`.
class Hello {
  const Hello({required this.apiVersion, required this.botsVersion, required this.hostName, required this.via});

  final int apiVersion;
  final String botsVersion;
  final String hostName;

  /// `local` or `tailscale`.
  final String via;

  static Hello? parse(Object? v) {
    final m = _map(v);
    if (m['ok'] != true) return null;
    return Hello(apiVersion: _int(m['apiVersion']), botsVersion: _str(m['botsVersion']), hostName: _str(_map(m['host'])['name']), via: _str(m['via']));
  }
}
