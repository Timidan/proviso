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
const answerNames = { HOLD: ['Hold', 'r-out'], 'NO CALL': ['No call', 'r-none'], 'GO AHEAD': ['Go ahead', 'r-in'] };
// One row per token: two queued changes on one token are one result here, and identical steps show once.
const byToken = list => list.filter((r, i) => list.findIndex(x => x.token.address === r.token.address) === i);
const uniqueSteps = steps => steps.filter((s, i) => steps.findIndex(x => x.label === s.label && x.detail === s.detail) === i)
  .map(s => ({ ...s, detail: [...new Set(s.detail.split('; '))].join('; ') }));
// A sentence that starts with a token keeps the token's own spelling: "cbBTC is outside…", never "CbBTC".
const stripAnswer = message => message.replace(/^(HOLD|NO CALL|GO AHEAD):\s*/, '').replace(/^[a-z]+(?=[\s,.])/, w => w[0].toUpperCase() + w.slice(1));
function tokenWords(all) {
  const list = byToken(all);
  // With the visitor's rule, each token gets a row: its result against the vault's text and against the rule.
  // When the rule decides a token the text says nothing about, the text's column says so in plain muted words, not as a second answer.
  if (list.some(r => r.mine)) {
    const table = node('table', undefined, 'pair');
    const head = node('tr');
    ['Collateral', 'Vault’s text', 'Your rule'].forEach(h => { const th = node('th', h); th.scope = 'col'; head.append(th); });
    table.append(node('thead'), node('tbody'));
    table.tHead.append(head);
    list.forEach(r => {
      const row = node('tr');
      row.append(node('td', r.token.symbol));
      const quiet = r.verdict === 'no_call' && ['within', 'outside'].includes(r.mine?.verdict);
      [r.verdict, r.mine?.verdict].forEach((v, i) => {
        const [label, cls] = resultNames[v] ?? resultNames.no_call;
        const td = node('td');
        td.append(i === 0 && quiet ? node('span', r.reason === 'no categorical term in the text' ? 'Names no limit' : 'Can’t tell', 'meta') : node('strong', label, cls));
        row.append(td);
      });
      table.tBodies[0].append(row);
    });
    return table;
  }
  const words = node('p', undefined, 'result-words');
  list.forEach(r => {
    const item = node('span', r.token.symbol + ' ');
    const [label, cls] = resultNames[r.verdict] ?? resultNames.no_call;
    item.append(node('strong', label, cls));
    words.append(item);
  });
  return words;
}
const termText = r => r.kind === 'issuer' ? `issuer: ${r.issuer}` : r.kind === 'token_list' ? `tokens: ${(r.tokens ?? []).join(', ')}` : `asset class: ${r.asset_class}`;
// The visitor's rule, quoted, with the terms SERV pulled out of it. No terms: the answer already says why.
function ruleBlock(policy) {
  // The terms quote the rule; with none, quote the rule itself.
  const block = [node('h3', 'Your rule')];
  if (!policy.terms?.length) block.push(node('p', `“${policy.text}”`, 'rule-text'));
  else {
    const list = node('ul', undefined, 'terms');
    policy.terms.forEach(t => { const li = node('li'); li.append(node('mark', t.quote), ` — ${termText(t)}`); list.append(li); });
    block.push(list);
  }
  return block;
}
async function runCheck(control) {
  if (running || !panel) return;
  running = true;
  finish();
  const form = control.closest('form');
  const policy = form?.elements.policy?.value.trim() ?? '';
  // A chip shows which vault it chose, so Enter afterwards searches that vault.
  if (form?.elements.q && control.dataset.name) { form.elements.q.value = control.dataset.name; form.elements.q.setCustomValidity(''); }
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
    const response = await fetch(`${control.dataset.check}/check`, policy
      ? { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ policy }) }
      : { method: 'POST', headers: { accept: 'application/json' } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The live check is unavailable. Try again in a minute.');
    const heading = node('h2', data.vault?.name ?? 'No Morpho vault at this address');
    const stamp = node('p', `Read ${date(data.at)}. Repeated checks within one minute return this result.`, 'meta');
    const steps = node('ol', undefined, 'run-steps');
    uniqueSteps(data.steps).forEach(step => {
      const li = node('li');
      li.append(node('span', step.label), node('small', `${step.by} · ${step.detail}`));
      steps.append(li);
    });
    const answer = node('div', undefined, 'answer');
    if (data.answer) {
      const [label, cls] = answerNames[data.answer] ?? answerNames['NO CALL'];
      answer.append(node('p', label, 'answer-word ' + cls), node('p', stripAnswer(data.message)));
    }
    const result = node('div', undefined, 'run-result');
    if (data.policy) result.append(...ruleBlock(data.policy));
    const words = tokenWords(data.results);
    result.append(words);
    // The answer already says why a token gets no call; only an outside or within statement adds its quote.
    byToken(data.results).filter(r => r.verdict !== 'no_call').forEach(r => result.append(node('p', r.statement)));
    if (!data.results.length) result.append(node('p', data.vault ? 'No change is waiting to take effect.' : 'No Morpho vault found on this network.'));
    if (!data.results.length) result.append(node('p', 'A cap, the limit on how much a vault may lend against a token, is permission to lend, not money lent.'));
    // With a rule, what it lends against now gets the same table as the caps in effect.
    if (data.policy && data.lent?.length) result.append(node('h3', 'Money lent against it now'), tokenWords(data.lent));
    if (data.permitted?.length) result.append(node('h3', 'Allowed now, nothing lent yet'), tokenWords(data.permitted));
    (data.lent ?? []).filter(l => l.verdict === 'outside').forEach(l => result.append(node('p', `Lent against ${l.token.symbol}, outside the stated text: “${l.clause}”.`)));
    result.append(node('p', 'This live check did not add a result to the record.', 'meta'));
    const link = node('a', data.vault ? 'Open the vault →' : 'Find another vault →');
    link.href = data.vault ? control.dataset.check + (policy ? `?check=1&policy=${encodeURIComponent(policy)}` : '') : '/search';
    result.append(link);
    // The answer first, then the tokens. On the home page the steps fold away under one line; on a vault page they stay open.
    const how = document.createElement('details');
    how.className = 'run-how';
    how.open = !document.querySelector('.hero');
    how.append(node('summary', `How it was checked: ${steps.children.length} steps, each by code, SERV or Kite`), steps);
    panel.replaceChildren(heading, answer, result, how, stamp);
    panel.scrollIntoView({ block: 'start', behavior: reduced.matches ? 'auto' : 'smooth' });
    const announce = () => {
      status.textContent = data.message ? `${(answerNames[data.answer] ?? answerNames['NO CALL'])[0]}. ${stripAnswer(data.message)}` : result.textContent;
    };
    if (reduced.matches) { finish(); announce(); }
    else {
      // Folded steps are not staged: the result must not wait for steps nobody can see.
      const sequence = how.open ? [...steps.children, result] : [result];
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
    retry.href = `${control.dataset.check}?check=1${policy ? `&policy=${encodeURIComponent(policy)}` : ''}`;
    panel.append(retry);
    status.textContent = `Live check unavailable. ${error.message}`;
  } finally {
    running = false;
    controls.forEach(el => el.removeAttribute('aria-disabled'));
  }
}
// Enter with no vault keeps the visitor here: the browser focuses the vault field and says what it needs.
const vaultField = document.querySelector('.hero #q');
vaultField?.addEventListener('invalid', () => vaultField.setCustomValidity('Name a vault first: type its name or address, or pick one below.'));
vaultField?.addEventListener('input', () => vaultField.setCustomValidity(''));
// The example rule fills the rule field; the next vault chip runs the check with it.
document.querySelectorAll('[data-rule]').forEach(button => button.addEventListener('click', () => {
  const field = button.closest('form')?.elements.policy;
  if (!field) return;
  field.value = button.dataset.rule;
}));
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
  // An empty rule stays out of the address, so a search without one is unchanged.
  const rule = form.elements.policy;
  if (rule && !rule.value.trim()) rule.disabled = true;
  const status = form.querySelector('.searching');
  if (status) status.textContent = /^0x[0-9a-f]{40}$/i.test(query) ? 'Reading Morpho…' : 'Searching…';
  form.querySelector('button[type="submit"], button.btn')?.setAttribute('aria-busy', 'true');
}));
// Coming back from the results page should not leave the form looking busy.
window.addEventListener('pageshow', () => {
  document.querySelectorAll('.searching').forEach(s => { s.textContent = ''; });
  document.querySelectorAll('[aria-busy="true"]').forEach(b => b.removeAttribute('aria-busy'));
  document.querySelectorAll('input[name="policy"]').forEach(i => { i.disabled = false; });
});
