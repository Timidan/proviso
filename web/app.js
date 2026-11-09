const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const ease = 'cubic-bezier(.2,.7,.25,1)';
const panel = document.querySelector('#live-check');
const status = document.querySelector('#check-status');
const controls = [...document.querySelectorAll('[data-check]')];
let running = false;
let timers = [];
function finish() {
  timers.forEach(clearTimeout);
  timers = [];
  panel?.querySelectorAll('[data-pending]').forEach(el => {
    delete el.dataset.pending;
    el.removeAttribute('aria-hidden');
    el.inert = false;
  });
  panel?.removeAttribute('aria-busy');
}
function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
const date = value => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' }).format(new Date(value)) + ' UTC';
const resultNames = { outside: ['Outside', 'r-out'], within: ['Within', 'r-in'], no_call: ['No call', 'r-none'] };
async function runCheck(control) {
  if (running || !panel) return;
  running = true;
  finish();
  controls.forEach(el => el.setAttribute('aria-disabled', 'true'));
  panel.hidden = false;
  panel.setAttribute('aria-busy', 'true');
  panel.replaceChildren(node('h2', control.dataset.name), node('p', 'Reading Morpho. The completed check will show its steps here.'));
  status.textContent = 'Reading Morpho.';
  if (!reduced.matches) control.animate([
    { transform: 'translate(0,0)' }, { transform: 'translate(-3px,1px)', offset: .25 },
    { transform: 'translate(2px,-1px)', offset: .65 }, { transform: 'translate(0,0)' }
  ], { duration: 360, easing: ease });
  try {
    const response = await fetch(`${control.dataset.check}/check`, { method: 'POST', headers: { accept: 'application/json' } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The live check is unavailable. Try again in a minute.');
    const heading = node('h2', data.vault?.name ?? 'No Morpho Vault V2 at this address');
    const stamp = node('p', `Read ${date(data.at)}. Repeated checks within one minute return this result.`, 'meta');
    const steps = node('ol', undefined, 'run-steps');
    data.steps.forEach(step => {
      const li = node('li');
      li.append(node('span', step.label), node('small', `${step.by} · ${step.detail}`));
      steps.append(li);
    });
    const result = node('div', undefined, 'run-result');
    const words = node('p', undefined, 'result-words');
    data.results.forEach(r => {
      const item = node('span', r.token.symbol + ' ');
      const [label, cls] = resultNames[r.verdict] ?? resultNames.no_call;
      item.append(node('strong', label, cls));
      words.append(item);
    });
    result.append(words);
    data.results.forEach(r => result.append(node('p', r.statement)));
    if (!data.results.length) result.append(node('p', data.vault ? 'No queued collateral cap increases.' : 'No Morpho Vault V2 found on this network.'));
    if (!data.results.length) result.append(node('p', 'A queued cap is permission to lend, not an allocation.'));
    result.append(node('p', 'This live check did not add a result to the record.', 'meta'));
    const link = node('a', data.vault ? 'Open the vault →' : 'Find another vault →');
    link.href = data.vault ? control.dataset.check : '/search';
    result.append(link);
    panel.replaceChildren(heading, stamp, steps, result);
    const announce = () => {
      status.textContent = data.results.length ? data.results.map(r => r.statement).join(' ') : result.textContent;
    };
    if (reduced.matches) { finish(); announce(); }
    else {
      const sequence = [...steps.children, result];
      sequence.forEach(el => { el.dataset.pending = ''; el.setAttribute('aria-hidden', 'true'); el.inert = true; });
      sequence.forEach((el, i) => timers.push(setTimeout(() => {
        delete el.dataset.pending;
        el.removeAttribute('aria-hidden');
        el.inert = false;
        // Staging and timing: the actual completed steps lead to the result.
        el.animate([{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 360, easing: ease });
        if (el === result) {
          // A restrained settle gives the result weight, with near-constant area.
          words.querySelectorAll('strong').forEach((word, n) => word.animate([
            { opacity: 0, transform: 'translateY(-8px) scale(.98,1.02)' },
            { opacity: 1, transform: 'translateY(1px) scale(1.02,.98)', offset: .72 },
            { opacity: 1, transform: 'translateY(0) scale(1)' }
          ], { duration: 460, delay: n * 80, easing: ease, fill: 'backwards' }));
          finish(); announce();
        } else status.textContent = `Step ${i + 1}: ${el.textContent}`;
      }, 120 + i * 520)));
    }
  } catch (error) {
    finish();
    panel.replaceChildren(node('h2', 'Live check unavailable'), node('p', error.message));
    const retry = node('a', 'Read the vault page →');
    retry.href = `${control.dataset.check}?check=1`;
    panel.append(retry);
    status.textContent = `Live check unavailable. ${error.message}`;
  } finally {
    running = false;
    controls.forEach(el => el.removeAttribute('aria-disabled'));
  }
}
controls.forEach(control => control.addEventListener('click', event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  runCheck(control);
}));

// Roll only changed countdown digits. Ordinary text remains the no-script state.
const clock = document.querySelector('.when[data-at]');
let clockValue = '';
function tick() {
  document.querySelectorAll('[data-at]').forEach(el => {
    const seconds = Math.max(0, Math.floor((Date.parse(el.dataset.at) - Date.now()) / 1000));
    if (!Number.isFinite(seconds)) return;
    const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60), sec = seconds % 60;
    const value = !seconds ? 'Can take effect' : el === clock && !reduced.matches ? `in ${d} d ${String(h).padStart(2, '0')} h ${String(m).padStart(2, '0')} m ${String(sec).padStart(2, '0')} s` : d ? `in ${d} d ${h} h` : `in ${h} h ${m} m`;
    if (el !== clock || reduced.matches) { el.textContent = value; return; }
    if (value === clockValue) return;
    el.setAttribute('aria-label', value);
    el.replaceChildren();
    [...value].forEach((char, i) => {
      const digit = node('span'); digit.setAttribute('aria-hidden', 'true');
      if (/\d/.test(char)) {
        digit.className = 'clock-digit';
        const next = node('span', char); digit.append(next);
        if (clockValue[i] && clockValue[i] !== char && !running) {
          const old = node('span', clockValue[i], 'old-digit'); digit.append(old);
          old.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-100%)', opacity: 0 }], { duration: 300, easing: ease }).onfinish = () => old.remove();
          next.animate([{ transform: 'translateY(100%)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 300, easing: ease });
        }
      } else digit.textContent = char;
      el.append(digit);
    });
    clockValue = value;
  });
}
tick();
let clockTimer = setInterval(tick, reduced.matches ? 30_000 : 1000);
const observer = new IntersectionObserver(entries => {
  entries.filter(e => e.isIntersecting).forEach(({ target }) => {
    if (!reduced.matches) target.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 620, easing: 'cubic-bezier(.45,0,.2,1)' });
    observer.unobserve(target);
  });
}, { threshold: .65 });
document.querySelectorAll('.clause-ink').forEach(el => observer.observe(el));
reduced.addEventListener('change', () => {
  clearInterval(clockTimer);
  if (reduced.matches) { finish(); document.getAnimations().forEach(a => a.finish()); }
  tick(); clockTimer = setInterval(tick, reduced.matches ? 30_000 : 1000);
});


// Copy buttons on code panels copy the panel that is showing. The button's word confirms the copy.
document.addEventListener('click', event => {
  const button = event.target.closest('[data-copy]');
  if (!button || !navigator.clipboard) return;
  const scope = button.closest('.code-panel');
  const pre = scope.querySelector('[role="tabpanel"]:not([hidden]) pre') ?? scope.querySelector('pre');
  navigator.clipboard.writeText(pre.textContent).then(() => {
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy'; }, 1500);
  });
});

// Tabs: click or arrow keys pick a tab; its panel shows and the others hide.
function selectTab(tab) {
  const list = tab.closest('[role="tablist"]'), group = tab.closest('[data-tabs]');
  for (const t of list.querySelectorAll('[role="tab"]')) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    group.querySelector('#' + t.getAttribute('aria-controls')).hidden = !on;
  }
}
document.addEventListener('click', event => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) selectTab(tab);
});
document.addEventListener('keydown', event => {
  const tab = event.target.closest('[role="tab"]');
  if (!tab || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  const all = [...tab.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
  const next = all[(all.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
  selectTab(next);
  next.focus();
  event.preventDefault();
});

// Search waits on the server, which reads Morpho for a full address. Say so the moment it is sent.
document.querySelectorAll('form[role="search"]').forEach(form => form.addEventListener('submit', () => {
  const query = form.querySelector('input[name="q"]')?.value.trim() ?? '';
  const status = form.querySelector('.searching');
  if (status) status.textContent = /^0x[0-9a-f]{40}$/i.test(query) ? 'Reading Morpho…' : 'Searching…';
  form.querySelector('button[type="submit"], button.btn')?.setAttribute('aria-busy', 'true');
}));
// Coming back from the results page should not leave the form looking busy.
window.addEventListener('pageshow', () => {
  document.querySelectorAll('.searching').forEach(s => { s.textContent = ''; });
  document.querySelectorAll('[aria-busy="true"]').forEach(b => b.removeAttribute('aria-busy'));
});
