// The team, drawn from the face in icon.svg: one white head, eyes in the bot's own colour, one thing that tells
// what it does. Colours are the ones the plugin gives these bots (lib/teams.mjs).
const W = '#fff';
const line = (d, w = 6, c = W) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const mast = line('M80 40V56', 7);
const EYES = '<circle cx="58" cy="94" r="10.5"/><circle cx="102" cy="94" r="10.5"/>';
const SMILE = 'M62 117Q80 131 98 117';

const PARTS = {
  atlas: { top: `<path d="M54 46 50 20l16 11L80 14l14 17 16-11-4 26z" fill="${W}"/>` },
  compass: { top: mast + `<path d="M80 6l10 17-10 17-10-17z" fill="${W}"/><path d="M80 6l10 17H70z" fill="var(--c)" opacity=".55"/>` },
  forge: { top: mast + `<circle cx="80" cy="28" r="9" fill="none" stroke="${W}" stroke-width="7"/><circle cx="80" cy="28" r="14.5" fill="none" stroke="${W}" stroke-width="6" stroke-dasharray="5.6 5.8"/>` },
  echo: { top: mast + `<circle cx="80" cy="31" r="7.5" fill="${W}"/>` + line('M97 19a17 17 0 0 1 0 24M63 19a17 17 0 0 0 0 24', 5.5) + line('M108 10a30 30 0 0 1 0 42M52 10a30 30 0 0 0 0 42', 5.5) },
  harbor: { top: line('M20 92C20 26 140 26 140 92', 8), front: line('M28 112C30 126 40 129 50 128', 5, 'var(--c)') + '<circle cx="54" cy="127" r="6.5" fill="var(--c)"/>', mouth: 'M72 117Q84 128 100 115' },
  ledger: { top: mast + `<circle cx="80" cy="31" r="9" fill="${W}"/>`, front: line('M40 94a18 18 0 1 0 36 0a18 18 0 1 0-36 0M84 94a18 18 0 1 0 36 0a18 18 0 1 0-36 0M76 92q4-4 8 0', 4.5, 'var(--c)'), eyes: '<circle cx="58" cy="94" r="7.5"/><circle cx="102" cy="94" r="7.5"/>', mouth: 'M68 122Q80 130 92 122' },
  builder: { over: `<path d="M30 70a50 44 0 0 1 100 0z" fill="${W}"/><path d="M72 24h16v26H72z" fill="${W}"/>` + line('M22 72H138', 6, 'var(--c)') },
  tester: { top: line('M62 56C60 40 52 32 40 28M98 56c2-16 10-24 22-28', 6) + `<circle cx="38" cy="27" r="7" fill="${W}"/><circle cx="122" cy="27" r="7" fill="${W}"/>`, front: '<circle cx="102" cy="94" r="20" fill="none" stroke="var(--c)" stroke-width="5"/>' + line('M117 109l13 14', 7, 'var(--c)') },
  review: { top: mast + `<circle cx="80" cy="31" r="9" fill="${W}"/>`, front: '<path d="M38 82h36v16a10 10 0 0 1-10 10H48a10 10 0 0 1-10-10zM86 82h36v16a10 10 0 0 1-10 10H96a10 10 0 0 1-10-10z" fill="none" stroke="var(--c)" stroke-width="5" stroke-linejoin="round"/>' + line('M74 88h12', 5, 'var(--c)'), eyes: '<circle cx="58" cy="94" r="6.5"/><circle cx="102" cy="94" r="6.5"/>', mouth: 'M68 122H92' },
  quill: { top: line('M80 56C80 40 88 26 104 12', 5) + `<path d="M82 42C78 22 94 6 118 4c2 22-10 38-36 38z" fill="${W}"/>` + line('M84 40l22-24', 3, 'var(--c)') },
  scout: { top: mast + `<path d="M56 14a26 26 0 0 0 40 30z" fill="${W}"/>` + line('M78 28l16-14', 5) + `<circle cx="97" cy="11" r="5.5" fill="${W}"/>`, eyes: '<circle cx="62" cy="90" r="10.5"/><circle cx="106" cy="90" r="10.5"/>' },
  pixel: { top: `<path d="M74 44h12v12H74zM74 32h12v12H74zM62 20h12v12H62zM86 20h12v12H86zM74 8h12v12H74z" fill="${W}"/>`, eyes: '<path d="M48 84h20v20H48zM92 84h20v20H92z"/>' },
  memo: { top: mast + `<circle cx="80" cy="31" r="9" fill="${W}"/>`, front: '<g transform="rotate(-32 132 62)"><path d="M122 30h16v52l-8 14-8-14z" fill="#fff" stroke="var(--c)" stroke-width="4.5" stroke-linejoin="round"/><path d="M122 42h16" stroke="var(--c)" stroke-width="4.5"/></g>' },
  analyst: { top: `<path d="M56 38h12v18H56zM74 26h12v30H74zM92 12h12v44H92z" fill="${W}"/>` },
  market: { top: line('M80 56V44L64 30l12-8 16 10 18-22', 6) + line('M98 8l13 1-1 13', 6) },
  skeptic: { top: mast + `<circle cx="80" cy="31" r="9" fill="${W}"/>`, front: line('M46 80h24', 6, 'var(--c)') + line('M90 74q12-10 24-2', 6, 'var(--c)'), eyes: '<circle cx="58" cy="97" r="9"/><circle cx="102" cy="95" r="10.5"/>', mouth: 'M68 122L94 117' },
};

/** @param name  the bot's handle  @param idle  asleep: it has nothing to do */
export function bot(name, { idle = false } = {}) {
  const p = PARTS[name];
  const eyes = p.eyes ?? EYES;
  return `<svg class="face${idle ? ' idle' : ''}" viewBox="0 0 160 176" aria-hidden="true" focusable="false">
<path d="M16 176v-4a26 26 0 0 1 26-26h76a26 26 0 0 1 26 26v4z" fill="#000" opacity=".2"/>
<path d="M66 136h28v14H66z" fill="${W}" opacity=".7"/><rect x="14" y="82" width="16" height="30" rx="8" fill="${W}" opacity=".7"/><rect x="130" y="82" width="16" height="30" rx="8" fill="${W}" opacity=".7"/>
${p.top ?? ''}<rect x="26" y="54" width="108" height="86" rx="30" fill="${W}"/>${p.over ?? ''}
<g class="awake" fill="var(--c)">${eyes}</g><g class="asleep">${line('M48 96q10 8 20 0M92 96q10 8 20 0', 5, 'var(--c)')}</g>
${line(p.mouth ?? SMILE, 6, 'var(--c)')}${p.front ?? ''}</svg>`;
}
