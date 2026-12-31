// Light or dark, the team picker on the home page, copy buttons, and the chapter list folded on small screens.
// Every page reads fine without this file.

// Dark is the default. The choice is kept in this browser; a line in each page's <head> puts it back before the first
// paint. The key names the project because every site on kadaliao.github.io shares one storage.
const THEME = 'dsh-bots-theme';
const root = document.documentElement;
const themeButton = document.querySelector('.theme');
function paint(light) {
  if (light) root.dataset.theme = 'light'; else delete root.dataset.theme;
  themeButton.title = light ? themeButton.dataset.dark : themeButton.dataset.light;
  themeButton.setAttribute('aria-label', themeButton.title);
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--paper').trim();
}
/** What was picked last, on any page; what the page shows now when the browser keeps nothing. */
const picked = () => { try { return localStorage.getItem(THEME) === 'light'; } catch { return root.dataset.theme === 'light'; } };
paint(picked());
themeButton.addEventListener('click', () => {
  const light = root.dataset.theme !== 'light';
  try { localStorage.setItem(THEME, light ? 'light' : 'dark'); } catch { /* it holds for this page */ }
  paint(light);
});
// Picked in another tab, or before coming back to this page.
addEventListener('storage', (e) => { if (e.key === THEME) paint(picked()); });
addEventListener('pageshow', (e) => { if (e.persisted) paint(picked()); });

const tabs = [...document.querySelectorAll('[role=tab]')];
const crewOf = (tab) => document.getElementById(tab.getAttribute('aria-controls'));

function pick(tab, focus) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    crewOf(t).classList.toggle('on', on);
    crewOf(t).classList.toggle('run', on);
  }
  if (focus) tab.focus();
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => pick(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) { e.preventDefault(); pick(tabs[(i + step + tabs.length) % tabs.length], true); }
  });
});
if (tabs.length) pick(tabs[0]);

const say = document.documentElement.lang === 'en' ? ['Copy', 'Copied'] : ['复制', '已复制'];
for (const pre of document.querySelectorAll('.prose pre')) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'copy', textContent: say[0] });
  button.dataset.copied = say[1];
  pre.append(button);
}
document.addEventListener('click', async (e) => {
  const button = e.target.closest('.copy');
  if (!button) return;
  const label = button.textContent;
  await navigator.clipboard.writeText(button.parentElement.querySelector('code').textContent.trim());
  button.textContent = button.dataset.copied;
  setTimeout(() => { button.textContent = label; }, 1600);
});

if (matchMedia('(max-width: 760px)').matches) document.querySelector('.chapters details')?.removeAttribute('open');
