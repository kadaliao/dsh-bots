// The team picker on the home page, copy buttons, and the chapter list folded on small screens.
// Every page reads fine without this file.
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
