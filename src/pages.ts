import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { search, vkey, lentNow, lentOutsideNow, rulesOf, CHAINS, FREE_UNTIL } from './data.ts';
import { aboveDust } from './morpho.ts';
import type { Rule } from './rules.ts';
import type { Snapshot, Holding, Result, VaultMeta, Rules, CapNow } from './data.ts';
import { categoryWords, type LiveCheck, type Step } from './check.ts';

export const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// A sentence that starts with a token keeps the token's own spelling: "cbBTC is outside…", never "CbBTC".
const titleCase = (s: string) => s.replace(/^[a-z]+(?=[\s,.])/, w => w[0].toUpperCase() + w.slice(1));
const short = (s: string) => `${s.slice(0, 8)}…${s.slice(-6)}`;
export const network = (s: string) => s.toLowerCase();
export const vaultPath = (v: { network: string; address: string }) => `/vaults/${encodeURIComponent(network(v.network))}/${encodeURIComponent(v.address)}`;
const resultPath = (r: Result) => `/checks/${encodeURIComponent(r.hash)}`;
const vaultLink = (v: VaultMeta) => `<a href="${vaultPath(v)}">${esc(v.name)}</a>`;
const metaFor = (r: Result): VaultMeta => r.meta ?? { chain: r.chainId, network: r.chain, address: r.vault.address, name: r.vault.name, curator: r.curator, asset: '', decimals: 0 };
const EXPLORERS: Record<string, string> = { base: 'https://basescan.org', ethereum: 'https://etherscan.io', katana: 'https://katanascan.com' };
const words = { outside: ['Outside', 'r-out'], within: ['Within', 'r-in'], no_call: ['No call', 'r-none'] };
const states: Record<string, string> = { waiting: 'Waiting', can_take_effect: 'Can take effect', took_effect: 'Took effect', withdrawn: 'Withdrawn' };
const permission = 'A cap, the limit on how much a vault may lend against a token, is permission to lend, not money lent.';
const answerRule = 'The check gives one answer. Hold when a token that is queued, has a cap in effect, or is lent against is outside the vault’s stated text; a cap in effect counts with nothing lent, because the vault can lend against it with no further wait. No call when Proviso cannot vouch: it cannot place a token against the text, the vault publishes no text or one that names no limit Proviso can test, it lends through another vault Proviso does not read, or its cap increases have no wait. Go ahead otherwise, once SERV’s second pass on the reading finds nothing left out: before any go ahead it is asked whether the reading would accept collateral the text does not allow, and two answers must agree. A go ahead means the collateral matches the vault’s words; it says nothing about loan-to-value limits, oracles, liquidity, or the vault’s other roles and timelocks.';
const ruleWords = 'You can also add your own rule in plain words, such as “Only Bitcoin wrappers and staked ETH”, and each token is then compared with it as well as with the vault’s text. With a rule, the answer is Hold if a token is outside the vault’s text or outside your rule; No call if your rule names no limit Proviso can check, or a token cannot be placed against it; Go ahead if every token is within your rule and none is outside the vault’s text. SERV Reasoning reads each new rule two or three times and keeps the terms two reads agree on, and code makes every comparison. Your rule is not recorded.';
// Checked at each request, so the line changes on the day without a deploy.
const freeDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(FREE_UNTIL));
const priceLine = (where = 'this page') => Date.now() < Date.parse(FREE_UNTIL)
  ? `Proviso is free until ${freeDay}; from then an agent <a href="/api#check">pays $0.02 a check</a>, and ${where} stays free.`
  : `Agents <a href="/api#check">pay $0.02 a check</a>, and ${where} is free.`;
const resultNote = `<p class="meta below">Outside means outside the stated text. ${permission}</p>`;
export function day(iso: string | null | undefined) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(iso)).replace(',', '') + ' UTC';
}
const until = (iso: string) => {
  if (!Number.isFinite(Date.parse(iso))) return 'Time unavailable';
  const m = Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 60_000));
  return !m ? 'Can take effect' : m >= 1440 ? `in ${Math.floor(m / 1440)} d ${Math.floor(m % 1440 / 60)} h` : `in ${Math.floor(m / 60)} h ${m % 60} m`;
};
const amount = (raw: string | undefined, v?: Pick<VaultMeta, 'asset' | 'decimals'>) => {
  if (raw === undefined) return 'Not available';
  if (raw === '340282366920938463463374607431768211455') return 'No limit';
  if (!v?.asset) return `${esc(raw)} base units`;
  return `${(Number(raw) / 10 ** v.decimals).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${esc(v.asset)}`;
};
const capAmount = (r: { caps: Record<string, string> }, v?: VaultMeta) => r.caps.IncreaseAbsoluteCap !== undefined ? amount(r.caps.IncreaseAbsoluteCap, v) : r.caps.IncreaseRelativeCap !== undefined ? `${(Number(r.caps.IncreaseRelativeCap) / 1e16).toLocaleString('en-US')}% of vault` : 'Not available';
const word = (r: Pick<Result, 'verdict'>) => `<span class="${words[r.verdict]?.[1] ?? 'r-none'}">${esc(words[r.verdict]?.[0] ?? 'No call')}</span>`;
const state = (s: string) => esc(states[s] ?? 'State unavailable');
const empty = (message: string) => `<p class="empty">${esc(message)}</p>`;
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60_000); return m < 120 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const freshness = (s: Snapshot) => !s.run ? 'First read pending' : Date.now() - Date.parse(s.run.at) > 40 * 60_000 ? `Vaults last read ${day(s.run.at)}, ${ago(s.run.at)}` : `${s.run.vaults} vaults read ${day(s.run.at)}`;
// Cloudflare tells browsers to keep static files for hours, so the links carry a hash of the files: a deploy changes the URL.
const assetVersion = createHash('sha256').update(readFileSync('web/app.css')).update(readFileSync('web/app.js')).digest('hex').slice(0, 10);
const nav = `<header class="top"><a class="word" href="/" aria-label="Proviso home"><span class="logo" aria-hidden="true">P</span>Proviso</a><nav aria-label="Main"><a href="/#queued">Queued now</a><a href="/history">History</a><a href="/docs">Docs</a></nav><a class="api" href="/api">Use the API</a></header>`;
const footer = `<div class="wrap"><footer><span>Proviso compares a vault’s words with a token list. It holds no deposits and gives no advice.</span><span><a href="/history">History</a> · <a href="/docs">Docs</a> · <a href="/docs#privacy">Privacy and terms</a></span></footer></div>`;
const BASE = 'https://proviso.timidan.xyz';
const DESCRIPTION = 'Proviso checks the collateral a Morpho vault’s curator has queued against the vault’s own published text, and records a dated result before the change can take effect.';
// Description, link-preview card and icons. The card image is one for the whole site; each page's own words go in its description.
export const headTags = (title: string, description = DESCRIPTION) => `<meta name="description" content="${esc(description)}"><meta property="og:type" content="website"><meta property="og:site_name" content="Proviso"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${BASE}/media/share.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Proviso: check that a Morpho vault does what it says"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/media/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/media/apple-touch-icon.png">`;
function page(meta: string | { title: string; description: string }, heading: string, sub: string, content: string) {
  const title = typeof meta === 'string' ? meta : meta.title;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Proviso</title>${headTags(`${title} · Proviso`, typeof meta === 'string' ? undefined : meta.description)}<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="/app.css?v=${assetVersion}"><script src="/app.js?v=${assetVersion}" defer></script></head><body><a class="skip" href="#content">Skip to content</a><div class="dusk">${nav}<div class="wrap page-head"><h1>${heading}</h1>${sub ? `<p>${sub}</p>` : ''}</div></div><div class="light-surface"><main class="wrap page-content" id="content">${content}</main>${footer}</div></body></html>`;
}
export const errorPage = (title: string, message: string) => page(title, esc(title), '', `<div class="prose"><p>${esc(message)}</p><p><a href="/">Return home</a> · <a href="/search">Find a vault</a></p></div>`);
function table(label: string, headings: string[], rows: string, extra = '') {
  return `<div class="tbl" role="region" aria-label="${esc(label)}" tabindex="0"><table ${extra}><thead><tr>${headings.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
function marked(text: string, clauses: string[]) {
  const quotes = [...new Set(clauses.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!quotes.length) return esc(text);
  const pattern = new RegExp(quotes.map(q => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  let out = '', start = 0;
  for (const match of text.matchAll(pattern)) {
    // A long clause wraps with the sentence instead of standing as a block of its own.
    out += esc(text.slice(start, match.index)) + `<mark class="clause${match[0].length > 40 ? ' long' : ''}"><span aria-hidden="true" class="clause-ink"></span>${esc(match[0])}</mark>`;
    start = match.index! + match[0].length;
  }
  return out + esc(text.slice(start));
}
const termLine = (r: Rule) => `<mark>${esc(r.quote)}</mark> — ${esc(r.kind === 'issuer' ? `issuer: ${r.issuer}` : r.kind === 'token_list' ? `tokens: ${(Array.isArray(r.tokens) ? r.tokens : []).join(', ')}` : `asset class: ${r.asset_class}`)}`;
function terms(rules?: Rules) {
  if (!rules) return `<p class="meta below">Terms unavailable. No stored extraction for this text.</p>`;
  if (!rules.rules.length) return `<p class="meta below">SERV found no categorical term in this text.</p>`;
  return `<ul class="terms">${rules.rules.map(r => `<li>${termLine(r)}</li>`).join('')}</ul><p class="meta below">SERV · ${esc(rules.model)} · extracted ${day(rules.at)}</p>`;
}
// Morpho's own token logo, beside the symbol that carries the meaning.
const logoImg = (url?: string) => url ? `<img class="token-logo" src="${esc(url)}" alt="" width="16" height="16" referrerpolicy="no-referrer">` : '';
const countdown = (r: Pick<Result, 'validFrom' | 'state'>) => r.state === 'waiting' || r.state === 'can_take_effect' ? `<span data-at="${esc(r.validFrom)}">${until(r.validFrom)}</span><span class="meta">${day(r.validFrom)}</span>` : state(r.state);
function resultRows(rows: Result[], includeVault = false) {
  return rows.map(r => `<tr><td>${countdown(r)}</td>${includeVault ? `<td>${vaultLink(metaFor(r))}<span class="meta">${esc(r.chain)}</span></td><td>${esc(r.curator || 'Not named')}</td>` : ''}<td>${logoImg(r.token.logo)}<a href="${resultPath(r)}">${esc(r.token.symbol)}</a></td><td class="num">${capAmount(r, r.meta)}</td><td>${word(r)}</td><td class="wrapcell">${r.clause ? `<mark>${esc(r.clause)}</mark>` : `<span class="r-none">${esc(titleCase(r.reason === 'no categorical term in the text' ? 'its text names no limit Proviso can test' : r.reason))}</span>`}</td></tr>`).join('');
}
function sentence(r: Pick<Result, 'verdict' | 'token' | 'reason'>, v: VaultMeta) {
  return r.verdict === 'no_call' ? `${word(r)} on ${esc(r.token.symbol)} in ${vaultLink(v)}` : `${esc(r.token.symbol)} is <span class="${words[r.verdict][1]}">${r.verdict === 'outside' ? 'outside' : 'within'} the stated text</span> of ${vaultLink(v)}`;
}
// The record head of 3 Nov 2026, 17:38 UTC is in Bitcoin block 974419, so every result recorded before it is covered.
const ANCHOR = { before: '2026-11-03T17:38:00Z', block: 974419, mined: '2026-11-03T17:54:00Z', file: '/proofs/record-head-bd4507cb.ots' };
function story(r: Result, v: VaultMeta) {
  const end = r.outcomes.findLast(o => o.state === 'took_effect' || o.state === 'withdrawn');
  return `<ol class="timeline"><li><span class="t">${day(r.at)}</span><a href="${resultPath(r)}">Recorded ${word(r)}</a></li>${Date.parse(r.at) <= Date.parse(ANCHOR.before) ? `<li><span class="t">${day(ANCHOR.mined)}</span><a href="${ANCHOR.file}">Record’s hash written into Bitcoin block ${ANCHOR.block}</a></li>` : ''}<li><span class="t">${day(r.validFrom)}</span>${r.state === 'waiting' ? `Can take effect · <span data-at="${esc(r.validFrom)}">${until(r.validFrom)}</span>` : 'The wait ended'}</li>${end ? `<li><span class="t">${day(end.at)}</span>${state(end.state)}${end.state === 'took_effect' && end.cap ? ` · cap ${amount(end.cap.absolute, v)}` : ''}</li>` : ''}</ol>`;
}
function lead(r: Result | undefined, s: Snapshot) {
  if (!r) return empty(s.run ? 'No Outside result recorded. The queue below includes every recorded result.' : 'First read pending. Results will appear after Morpho has been read.');
  const v = metaFor(r), text = s.texts.get(vkey(r.chainId, r.vault.address))?.find(t => t.hash === r.textHash)?.text;
  const cap = s.caps.get(vkey(r.chainId, r.vault.address))?.find(c => c.kind === 'Collateral' && c.tokenAddress.toLowerCase() === r.token.address.toLowerCase());
  return `<article class="lead"><div class="says"><h2 class="big">${sentence(r, v)}</h2><p class="stated">${text ? `“${marked(text, r.clause.split(' | '))}”` : 'Stated text unavailable.'}</p><p class="meta src">The vault’s text on Morpho · sha256 ${esc(r.textHash.slice(0, 12))}</p></div><div class="queued">${story(r, v)}<dl class="facts"><dt>Collateral</dt><dd>${logoImg(r.token.logo)}<a href="${resultPath(r)}">${esc(r.token.symbol)}</a> <code>${esc(short(r.token.address))}</code>, ${esc(r.chain)}</dd><dt>Lending limit waiting</dt><dd class="mono">${capAmount(r, v)}</dd><dt>Lending limit now</dt><dd>${cap ? amount(cap.absolute, v) : s.caps.has(vkey(r.chainId, r.vault.address)) ? 'No collateral cap' : 'Not available'}</dd><dt>Lent against it</dt><dd>${cap ? amount(cap.allocation, v) : 'Not available'}</dd><dt>Run by</dt><dd>${esc(r.curator || 'Not named')}</dd></dl></div><div class="foot-line"><span>${permission}</span><a href="${resultPath(r)}">Open the check →</a></div></article>`;
}
const homeTemplate = readFileSync('web/home.html', 'utf8');
export function home(s: Snapshot) {
  const open = s.results.filter(r => !r.superseded && ['waiting', 'can_take_effect'].includes(r.state)).sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const done = s.results.filter(r => !r.superseded && ['took_effect', 'withdrawn'].includes(r.state)).reverse();
  const waiting = open.filter(r => r.state === 'waiting');
  // Gauntlet USDC RWA holds on money already lent, К3 on a cap nobody has used yet. Clearstar goes ahead and Uniswap's silent text gets no call.
  const chips = [['Gauntlet USDC RWA', 'Ethereum'], ['К3 cbMaxxxing USDC', 'Base'], ['Clearstar Solana Vault', 'Base'], ['Uniswap USDC', 'Ethereum']].flatMap(([name, net]) => {
    const v = [...s.vaults.values()].find(v => v.name === name && v.network === net);
    return v ? [`<a class="chip" rel="nofollow" href="${vaultPath(v)}?check=1" data-check="${vaultPath(v)}" data-name="${esc(v.name)}">${esc(v.name)}</a>`] : [];
  }).join('');
  const top = open.find(r => r.verdict === 'outside') ?? done.find(r => r.verdict === 'outside');
  const lentNowRows = lentOutsideNow(s), most = lentNowRows[0];
  // Under the search box: money lent outside a vault's text now, if any, else the latest recorded Outside result.
  const latest = most ? `<a class="latest" rel="nofollow" href="${vaultPath(most.v)}?check=1"><span class="r-out">Outside</span><span class="latest-text">${logoImg(most.c.logo)}${whole(most.c, most.v)} lent against ${esc(most.c.token)} in ${esc(most.v.name)}</span><span class="meta">${esc(share(most.c))}</span></a>`
    : top ? `<a class="latest" href="${resultPath(top)}"><span class="r-out">Outside</span><span class="latest-text">${logoImg(top.token.logo)}${esc(top.token.symbol)} in ${esc(metaFor(top).name)} · “${esc(top.clause)}”</span><span class="meta">recorded ${day(top.at)}</span></a>` : '';
  const fill: Record<string, string> = { v: assetVersion, latest, price: priceLine(), head: headTags('Proviso — Check that a Morpho vault does what it says'), connect: connectBar(), nav, footer, chips, readAt: esc(freshness(s)), lead: lead(open.find(r => r.verdict === 'outside') ?? done.find(r => r.verdict === 'outside'), s),
    lent: lentOutside(s, lentNowRows), rows: waiting.length ? resultRows(waiting, true) : '<tr><td colspan="7">No queued change is waiting.</td></tr>', queuedMeta: `${waiting.length} changes waiting to take effect, in ${new Set(waiting.map(r => vkey(r.chainId, r.vault.address))).size} vaults · ${esc(freshness(s))}`,
    after: done.length ? `<div class="tbl-head"><h2>After the wait</h2></div>${historyTable(s, s.entries.filter(e => e.entry.kind === 'outcome').slice().reverse())}` : '' };
  return homeTemplate.replace(/{{(\w+)}}/g, (_, k) => fill[k] ?? '');
}
function storedSteps(r: Result, s: Snapshot, rules?: Rules): Step[] {
  return [
    { label: 'Read the vault’s text and its waiting changes', by: 'Code', detail: `Morpho · recorded ${day(r.at)}` },
    { label: 'Pinned the text', by: 'Code', detail: `sha256 ${r.textHash}` },
    { label: 'Pulled out the terms', by: 'SERV', detail: rules ? `${rules.rules.length} ${rules.rules.length === 1 ? 'term' : 'terms'} · ${rules.model} · ${rules.usage?.total_tokens ?? 'Unknown'} tokens · extracted ${day(rules.at)}` : 'Stored extraction unavailable' },
    { label: 'Checked exact quotes', by: 'Code', detail: rules ? `${rules.rules.length} accepted; ${rules.dropped.length} dropped` : 'Extraction details unavailable' },
    { label: 'Identified the token by chain and address', by: 'Code', detail: `Facts file ${r.facts}` },
    ...(r.categories ? [{ label: `Read ${r.token.symbol}’s CoinGecko ${r.categories.name ? 'record' : 'categories'}`, by: 'Kite' as const,
      detail: r.categories.coinId ? `${r.categories.name ? `CoinGecko calls it ${r.categories.name} (${r.categories.coinId}${r.categories.symbol ? `, ${r.categories.symbol.toUpperCase()}` : ''}${r.categories.homepage ? `, ${r.categories.homepage}` : ''}) · categories: ` : ''}`
        + `${r.categories.list.length ? categoryWords(r.categories.list, s.facts) : 'No categories'} · bought through Kite Passport ${day(r.categories.at)}${r.categories.tx ? ` · Base tx ${r.categories.tx}` : ''}`
        : `Not listed on CoinGecko · looked up ${day(r.categories.at)}` }] : []),
    { label: `Compared ${r.token.symbol}`, by: 'Code', detail: `${titleCase(r.reason)} · rule version ${r.ruleVersion}. The model does not give the result.` },
  ];
}
function stepTable(steps: Step[]) {
  return table('Check steps', ['Step', 'Done by'], steps.map(step => `<tr><td>${esc(step.label)}<span class="meta">${esc(step.detail)}</span></td><td>${esc(step.by)}</td></tr>`).join(''), 'class="steps-table"');
}
const answers: Record<string, [string, string]> = { HOLD: ['Hold', 'r-out'], 'NO CALL': ['No call', 'r-none'], 'GO AHEAD': ['Go ahead', 'r-in'] };
const strong = (v: Result['verdict']) => `<strong class="${words[v]?.[1] ?? 'r-none'}">${words[v]?.[0] ?? 'No call'}</strong>`;
// With the visitor's rule, each token gets a row: its result against the vault's text and against the rule.
// When the rule decides a token the text says nothing about, the text's column says so in muted words, not as a second answer.
const textCell = (r: { verdict: Result['verdict']; reason?: string; mine?: { verdict: Result['verdict'] } }) => r.verdict === 'no_call' && (r.mine?.verdict === 'within' || r.mine?.verdict === 'outside')
  ? `<span class="meta">${r.reason === 'no categorical term in the text' ? 'Names no limit' : 'Can’t tell'}</span>` : strong(r.verdict);
const tokenWords = (all: { verdict: Result['verdict']; reason?: string; mine?: { verdict: Result['verdict'] }; token: { symbol: string; address: string } }[]) => { const list = byToken(all); return list.some(r => r.mine)
  ? `<table class="pair"><thead><tr><th scope="col">Collateral</th><th scope="col">Vault’s text</th><th scope="col">Your rule</th></tr></thead><tbody>${list.map(r => `<tr><td>${esc(r.token.symbol)}</td><td>${textCell(r)}</td><td>${strong(r.mine?.verdict ?? 'no_call')}</td></tr>`).join('')}</tbody></table>`
  : `<div class="result-words">${list.map(r => `<span>${esc(r.token.symbol)} ${strong(r.verdict)}</span>`).join('')}</div>`; };
// The visitor's rule, quoted, with the terms SERV pulled out of it. No terms: the answer already says why.
// The terms quote the rule; with none, quote the rule itself.
// One row per token (two queued changes on one token are one result), and identical steps once.
const byToken = <T extends { token: { address: string } }>(list: T[]) => list.filter((r, i) => list.findIndex(x => x.token.address === r.token.address) === i);
const uniqueSteps = (steps: Step[]) => steps.filter((st, i) => steps.findIndex(x => x.label === st.label && x.detail === st.detail) === i)
  .map(st => ({ ...st, detail: [...new Set(st.detail.split('; '))].join('; ') }));
const ruleBlock = (p: LiveCheck['policy']) => p ? `<h3>Your rule</h3>${p.terms?.length ? `<ul class="terms">${p.terms.map(r => `<li>${termLine(r)}</li>`).join('')}</ul>` : `<p class="rule-text">“${esc(p.text)}”</p>`}` : '';
function liveMarkup(live: LiveCheck, v: VaultMeta, s: Snapshot) {
  const [label, cls] = answers[live.answer ?? ''] ?? answers['NO CALL'];
  return `<h2>Live check · ${day(live.at)}</h2>${live.answer ? `<div class="answer"><p class="answer-word ${cls}">${label}</p><p>${esc(titleCase(live.message.replace(/^(HOLD|NO CALL|GO AHEAD):\s*/, '')))}</p></div>` : ''}${stepTable(uniqueSteps(live.steps))}<div class="run-result">${ruleBlock(live.policy)}${tokenWords(live.results)}${live.results.length ? byToken(live.results).filter(r => r.verdict !== 'no_call').map(r => {
    const saved = s.results.findLast(x => vkey(x.chainId, x.vault.address) === vkey(v.chain, v.address) && x.tx === r.tx && x.token.address.toLowerCase() === r.token.address.toLowerCase() && x.textHash === live.textHash && x.verdict === r.verdict);
    return `<p>${esc(r.statement)} ${saved ? `<a href="${resultPath(saved)}">Open recorded ${esc(r.token.symbol)} check</a>` : 'Not recorded by this check.'}</p>`;
  }).join('') : '<p>No change is waiting to take effect.</p>'}${live.results.length ? '' : `<p>${permission}</p>`}${live.policy && live.lent.length ? `<h3>Money lent against it now</h3>${tokenWords(live.lent)}` : ''}${live.lent.filter(l => l.verdict === 'outside').map(l => `<p>${amount(l.allocation, v)} is lent against ${esc(l.token.symbol)}, outside the stated text: “${esc(l.clause)}”.</p>`).join('')}${live.permitted.length ? `<h3>Allowed now, nothing lent yet</h3>${tokenWords(live.permitted)}` : ''}<p class="meta">This check did not add a result to the record.</p><a href="${vaultPath(v)}">Open the vault →</a></div>`;
}
function capsTable(v: VaultMeta, s: Snapshot) {
  const caps = s.caps.get(vkey(v.chain, v.address));
  if (!caps) return empty('Caps unavailable. No cap snapshot has been stored for this vault.');
  const collateral = lentNow(s, v.chain, v.address).sort((a, b) => Number(b.allocation) - Number(a.allocation) || a.token.localeCompare(b.token));
  const other = caps.filter(c => c.kind.toLowerCase() !== 'collateral');
  return (collateral.length ? table('Collateral caps', ['Collateral', 'Cap', 'Lent against it', 'Result'], collateral.map(c => `<tr><td>${logoImg(c.logo)}${esc(c.token || 'Unnamed token')}<span class="meta">${esc(short(c.tokenAddress))}</span></td><td class="num">${amount(c.absolute, v)}<span class="meta">${(Number(c.relative) / 1e16).toLocaleString('en-US')}% of vault</span></td><td class="num">${amount(c.allocation, v)}</td><td class="wrapcell">${word(c)}<span class="meta">${c.verdict !== 'no_call' ? `“${esc(c.clause)}”` : esc(titleCase(c.reason))}</span></td></tr>`).join('')) : empty('No collateral-type caps in the stored snapshot.')) + `<p class="meta below">Compared with the latest text at each read, and not added to the record. ${other.length} additional market or adapter caps. ${s.run ? `Last completed watcher read ${day(s.run.at)}.` : 'Read time unavailable.'}</p>`;
}
// Every tracked vault lending against collateral outside its stated text at the last read, largest first.
// Dust is left out by the check's rule (aboveDust in morpho.ts). ponytail: amounts in different assets are sorted as plain numbers.
// Money lent against collateral outside a vault's own text at the last read, the most money first. It leads the home page: a cap nobody
// has used yet matters less than money already lent.
type LentRow = ReturnType<typeof lentOutsideNow>[number];
const share = (c: LentRow['c']) => { const p = Number(c.allocation) / Number(c.total) * 100; return c.total && Number.isFinite(p) ? `${p < 10 ? +p.toFixed(1) : Math.round(p)}% of the vault` : ''; };
const whole = (c: LentRow['c'], v: VaultMeta) => `${Math.round(Number(c.allocation) / 10 ** v.decimals).toLocaleString('en-US')} ${esc(v.asset)}`;
// The home page's first block when money is lent outside a vault's own text: the amount, the text with its term marked, and where to check it now.
function lentLead({ v, c }: LentRow, s: Snapshot) {
  const text = s.texts.get(vkey(v.chain, v.address))?.at(-1);
  return `<article class="lead" id="lent"><div class="says"><h2 class="big">${whole(c, v)} lent against ${esc(c.token)}, <span class="r-out">outside the stated text</span> of ${vaultLink(v)}</h2><p class="stated">${text ? `“${marked(text.text, c.clause.split(' | '))}”` : 'Stated text unavailable.'}</p><p class="meta src">The vault’s text on Morpho${text ? ` · sha256 ${esc(text.hash.slice(0, 12))}` : ''}</p></div><div class="queued"><dl class="facts"><dt>Collateral</dt><dd>${logoImg(c.logo)}${esc(c.token)} <code>${esc(short(c.tokenAddress))}</code>, ${esc(v.network)}</dd><dt>Lent against it</dt><dd class="mono">${amount(c.allocation, v)}</dd><dt>Share of the vault</dt><dd>${esc(share(c).replace(' of the vault', '') || 'Not available')}</dd><dt>Run by</dt><dd>${esc(v.curator || 'Not named')}</dd><dt>Read</dt><dd>${esc(freshness(s))}</dd></dl></div><div class="foot-line"><span>Compared with the vault’s own text at the last read, and not added to the record.</span><a rel="nofollow" href="${vaultPath(v)}?check=1">Check it now →</a></div></article>`;
}
// The first row is the block above; a table follows only when more than one vault has money lent outside its text.
function lentOutside(s: Snapshot, rows: LentRow[]) {
  if (!rows.length) return '';
  if (rows.length === 1) return lentLead(rows[0], s);
  return `${lentLead(rows[0], s)}<div class="tbl-head"><h2>Money lent outside the stated text</h2><span class="meta">${esc(freshness(s))}</span></div>${table('Money lent outside the stated text', ['Vault', 'Run by', 'Collateral', 'Lent against it', 'Stated term'], rows.map(({ v, c }) => `<tr><td>${vaultLink(v)}<span class="meta">${esc(v.network)}</span></td><td>${esc(v.curator || 'Not named')}</td><td>${logoImg(c.logo)}${esc(c.token)}</td><td class="num">${amount(c.allocation, v)}<span class="meta">${share(c)}</span></td><td class="wrapcell"><mark>${esc(c.clause)}</mark></td></tr>`).join(''))}<p class="meta below">Compared at the last read with the vault’s own text on Morpho, and not added to the record. Open a vault to check it now.</p>`;
}
export function vaultPage(s: Snapshot, v: VaultMeta, live?: LiveCheck, failure?: string, rule = '') {
  const key = vkey(v.chain, v.address), tracked = s.vaults.has(key), versions = s.texts.get(key) ?? [];
  const text = live?.vault ? live.vault.text : versions.at(-1)?.text;
  const textHash = live?.textHash || versions.at(-1)?.hash || '';
  const results = s.results.filter(r => vkey(r.chainId, r.vault.address) === key);
  const open = results.filter(r => !r.superseded && ['waiting', 'can_take_effect'].includes(r.state));
  const last = results.at(-1);
  // Without a live check the page shows the last recorded check, so its terms panel shows the extraction that check used: one model name per page.
  const rules = (!live && last?.textHash === textHash ? rulesOf(s, last) : undefined) ?? s.rules.get(textHash);
  const liveRows = live?.results.map(r => {
    const saved = results.findLast(x => x.tx === r.tx && x.token.address.toLowerCase() === r.token.address.toLowerCase() && x.textHash === live.textHash && x.verdict === r.verdict);
    return `<tr><td>${countdown(r)}</td><td>${saved ? `<a href="${resultPath(saved)}">${esc(r.token.symbol)}</a>` : esc(r.token.symbol)}</td><td class="num">${capAmount(r, v)}</td><td>${word(r)}</td><td class="wrapcell">${esc(r.clause || r.reason)}</td></tr>`;
  }).join('');
  return page({ title: v.name, description: `${v.name}, curated by ${v.curator || 'an unnamed curator'}: what its text says it lends against, what its curator has queued, and what it lends against now.` }, esc(v.name), `${esc(v.network)} · Run by ${esc(v.curator || 'no one named')} · Lends ${esc(v.asset)} · <span title="${esc(v.address)}">${esc(short(v.address))}</span>`,
    `${!tracked ? `<div class="notice"><strong>Not tracked.</strong> This vault is not in Proviso’s tracked set: vaults under $500k or without published text are excluded. Nothing was recorded by this live check.</div>` : `<p class="meta">${esc(freshness(s))}</p>`}${failure ? `<div class="notice" role="status"><strong>Live check unavailable.</strong> ${esc(failure)} Stored data below keeps its original time.</div>` : ''}
    <div class="cols vault-layout"><div><section class="block vault-text"><h2>Stated text</h2><div class="panel">${text ? `<p class="stated">${marked(text, rules?.rules.map(r => r.quote) ?? last?.clause.split(' | ') ?? [])}</p>${terms(rules)}` : '<p class="stated">No published text.</p><p class="meta below">There is nothing to compare against.</p>'}</div>${textHash ? `<p class="meta below hash">sha256 ${esc(textHash)}</p>` : ''}</section>
    <section class="block vault-steps"><h2>${live ? 'Latest live check' : 'Last recorded check'}</h2><form class="actions" action="${vaultPath(v)}" method="get"><input type="hidden" name="check" value="1"><label class="sr-only" for="policy">Your rule, optional</label><input class="rule" id="policy" name="policy" maxlength="400" autocomplete="off" placeholder="Optional rule: Only Bitcoin wrappers and staked ETH" value="${esc(live?.policy?.text ?? rule)}"><button class="btn primary" data-check="${vaultPath(v)}" data-name="${esc(v.name)}">Check again</button><span class="meta">One run per vault per minute</span></form><section class="live-panel" id="live-check" aria-label="Live check" ${live ? '' : 'hidden'}>${live ? liveMarkup(live, v, s) : ''}</section><p class="sr-only" role="status" aria-live="polite" id="check-status"></p>${!live ? last ? `<p class="meta">${day(last.at)} · ${word(last)} on ${esc(last.token.symbol)}</p>${stepTable(storedSteps(last, s, rulesOf(s, last)))}${resultNote}` : empty('No recorded check. Check again to read the vault now.') : ''}</section>
    <section class="block vault-versions"><h2>Text versions</h2>${versions.length ? versions.slice().reverse().map((t, i) => `<details class="text-version"><summary>First seen ${day(t.firstSeen)} · <code>${esc(t.hash.slice(0, 12))}</code>${i === 0 ? ' · Latest' : ''}</summary><p class="hash">sha256 ${esc(t.hash)}</p><p>${esc(t.text)}</p></details>`).join('') : empty('No pinned text versions. This live check adds none.')}</section></div>
    <div><section class="block vault-queue"><h2>Waiting to take effect</h2>${(live ? live.results.length : open.length) ? table('Queued collateral changes', ['Can take effect', 'Collateral', 'Queued cap', 'Result', 'Stated term'], live ? liveRows! : resultRows(open)) : empty(live ? 'Nothing is waiting at this read.' : 'No open recorded results. Check again for the current queue.')}${resultNote}${live ? `<p class="meta below">Live read ${day(live.at)}. Live results are not appended to the record.</p>` : ''}</section>
    <section class="block vault-caps"><h2>Lending limits now</h2>${capsTable(v, s)}</section>
    <section class="block vault-history"><h2>History</h2>${results.length ? historyTable(s, s.entries.filter(e => vkey(e.entry.chainId, e.entry.vault.address) === key).slice().reverse(), false) + resultNote : empty('No results recorded for this vault.')}</section></div></div>`);
}
export function checkPage(s: Snapshot, r: Result, queuedAt: string | null) {
  const v = metaFor(r), rules = rulesOf(s, r), text = s.texts.get(vkey(r.chainId, r.vault.address))?.find(t => t.hash === r.textHash)?.text;
  const explorer = EXPLORERS[network(r.chain)];
  const final = r.outcomes.findLast(o => o.state === 'took_effect' || o.state === 'withdrawn');
  const timeline = `<ol class="timeline"><li><span class="t">${queuedAt ? day(queuedAt) : 'Queue time unavailable'}</span>Queued by ${esc(r.curator || 'an unnamed curator')}${queuedAt ? ' · transaction block time' : ' · see the transaction for its time'}</li><li><span class="t">${day(r.at)}</span>Recorded as ${word(r)}${r.verdict === 'outside' ? ' — outside the stated text' : ''}</li><li><span class="t">${day(r.validFrom)}</span>Can take effect${r.state === 'waiting' ? ` · <span data-at="${esc(r.validFrom)}">${until(r.validFrom)}</span>` : ''}</li>${r.outcomes.map(o => `<li id="outcome-${esc(o.hash)}"><span class="t">Seen ${day(o.at)}</span>${state(o.state)}${o.state === 'took_effect' ? ` · lent ${o.cap ? amount(o.cap.allocation, v) : 'amount unavailable'}` : ''}</li>`).join('')}${!final ? '<li><span class="t">Not recorded yet</span>Took effect or withdrawn</li>' : ''}</ol>`;
  return page({ title: `${r.token.symbol}: ${words[r.verdict][0]}`, description: r.verdict === 'no_call' ? `No call on ${r.token.symbol} in ${v.name}: ${r.reason}. Recorded ${day(r.at)}.` : `${r.token.symbol} is ${r.verdict} the stated text of ${v.name}: “${r.clause}”. Recorded ${day(r.at)}, before the change could take effect. ${permission}` }, sentence(r, v), `Recorded ${day(r.at)} · ${esc(r.chain)} · Check ${esc(r.hash.slice(0, 12))}`,
    `<p class="meta">${permission}</p><div class="cols"><div><section class="block"><h2>Stated text</h2><div class="panel"><p class="stated">${text ? marked(text, r.clause.split(' | ')) : 'The original text is unavailable.'}</p><dl class="facts"><dt>Collateral</dt><dd>${logoImg(r.token.logo)}${esc(r.token.symbol)}<br><span class="address">${explorer ? `<a href="${explorer}/token/${encodeURIComponent(r.token.address)}">${esc(r.token.address)}</a>` : esc(r.token.address)}</span></dd><dt>Queued cap</dt><dd>${capAmount(r, v)}</dd><dt>Transaction</dt><dd class="hash">${explorer ? `<a href="${explorer}/tx/${encodeURIComponent(r.tx)}">${esc(r.tx)}</a>` : esc(r.tx)}</dd><dt>Queued</dt><dd>${queuedAt ? day(queuedAt) : 'Time unavailable from the transaction'}</dd><dt>Can take effect</dt><dd>${day(r.validFrom)}</dd><dt>Decision</dt><dd>${esc(titleCase(r.reason))}</dd></dl></div></section><section class="block"><h2>After the wait</h2>${timeline}<p class="below">Now: <strong>${state(r.state)}</strong></p></section></div>
    <div><section class="block"><h2>How it was decided</h2>${stepTable(storedSteps(r, s, rules))}<dl class="facts"><dt>Model</dt><dd>${esc(r.model)}</dd><dt>Rule version</dt><dd>${esc(r.ruleVersion)}</dd><dt>Text hash</dt><dd class="hash">${esc(r.textHash)}</dd><dt>Facts hash</dt><dd class="hash">${esc(r.facts)}</dd><dt>Token usage</dt><dd>${esc(rules?.usage?.total_tokens ?? 'Not recorded')} total tokens in the stored extraction</dd></dl></section><section class="block"><h2>In the history</h2><dl class="facts"><dt>This check</dt><dd class="hash">${esc(r.hash)}</dd><dt>Previous hash</dt><dd class="hash">${r.prev ? esc(r.prev) : 'First entry'}</dd></dl><p class="below"><a href="/history.jsonl">Download history.jsonl</a></p><pre>node src/verify.ts history.jsonl</pre><p class="meta">Checks every hash and its link to the previous entry.</p></section></div></div>`);
}
function historyTable(s: Snapshot, entries: Snapshot['entries'], includeVault = true) {
  const results = new Map(s.results.map(r => [r.hash, r]));
  return table('Recorded history', ['Recorded', ...(includeVault ? ['Vault'] : []), 'Collateral', 'Result or outcome', 'Check'], entries.map(({ hash, entry: e }) => {
    const r = results.get(e.kind === 'outcome' ? e.of : hash);
    const v = r ? metaFor(r) : { network: e.chain, address: e.vault.address, name: e.vault.name } as VaultMeta;
    return `<tr id="entry-${esc(hash)}"><td>${day(e.at)}</td>${includeVault ? `<td>${vaultLink(v)}<span class="meta">${esc(e.chain)}</span></td>` : ''}<td>${logoImg(r?.token.logo)}${r ? `<a href="${resultPath(r)}">${esc(e.token.symbol)}</a>` : esc(e.token.symbol)}</td><td>${e.kind === 'outcome' ? `${state(e.state)}${e.state === 'took_effect' ? `<span class="meta">Lent ${e.cap ? amount(e.cap.allocation, r?.meta) : 'amount unavailable'}</span>` : ''}` : word(e)}</td><td>${r ? `<a href="${resultPath(r)}${e.kind === 'outcome' ? `#outcome-${encodeURIComponent(hash)}` : ''}"><code>${esc(hash.slice(0, 12))}</code></a>` : `<code>${esc(hash.slice(0, 12))}</code>`}</td></tr>`;
  }).join(''));
}
export function historyPage(s: Snapshot, filter: string | null) {
  const accepted = ['outside', 'within', 'no_call'].includes(filter ?? '') ? filter : null;
  const byHash = new Map(s.results.map(r => [r.hash, r]));
  const entries = s.entries.filter(({ entry: e }) => !accepted || (e.kind === 'outcome' ? byHash.get(e.of)?.verdict : e.verdict) === accepted).slice().reverse();
  return page({ title: 'History', description: 'Every result Proviso has recorded, hash-linked, with what happened after each wait.' }, 'History', `${s.entries.length} entries · ${esc(freshness(s))}`,
    `<nav class="filters" aria-label="Filter by result">${[[null, 'All results'], ['outside', 'Outside'], ['within', 'Within'], ['no_call', 'No call']].map(([value, label]) => `<a href="/history${value ? `?result=${value}` : ''}" ${value === accepted ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>${entries.length ? historyTable(s, entries) : empty('No entries for this result.')}${resultNote}<section class="block" style="margin-top:38px"><h2>Verify the record</h2><p class="meta">Current head hash</p><p class="hash">${esc(s.head || 'No entries yet')}</p><p><a href="/history.jsonl">Download history.jsonl</a></p><pre>node src/verify.ts history.jsonl</pre><p>The head hash of 3 Nov 2026, 17:38 UTC is anchored in Bitcoin block 974419, mined 3 Nov 2026, 17:54 UTC: <a href="/proofs/record-head-bd4507cb.ots">download the OpenTimestamps file</a>.</p><p class="meta">Bitcoin confirmation must be checked with OpenTimestamps; this page does not check it. <a href="/docs#verify">Verification commands</a></p></section>`);
}
function holding(h: Holding) {
  const v = h.vault, unit = { asset: v.asset.symbol, decimals: v.asset.decimals };
  return `<section class="block"><h3><a href="${vaultPath({ network: v.chain, address: v.address })}">${esc(v.name)}</a></h3><p class="meta">${esc(v.chain)} · You hold ${amount(h.assets, unit)}${h.usd === null ? '' : ` · $${Math.round(h.usd).toLocaleString('en-US')}`}</p>`
    + (h.rules?.length ? `<ul class="terms">${h.rules.map(r => `<li>${termLine(r)}</li>`).join('')}</ul>` : `<p class="empty">${h.vault.kind === 'v1' ? 'Vault V1: checked live, not tracked.' : !h.tracked ? 'Not tracked: under $500k or no published text.' : !h.rules ? 'Terms not read yet.' : 'This vault’s text makes no promise you can check.'}</p>`)
    + (h.waiting.length ? table('Waiting changes', ['Can take effect', 'Collateral', 'Queued cap', 'Result', 'Stated term'], resultRows(h.waiting)) : '')
    + (h.outside.length ? table('Lent outside the stated text', ['Collateral', 'Lent against it', 'Stated term'], h.outside.map(c => `<tr><td>${logoImg(c.logo)}${esc(c.token || 'Unnamed token')}</td><td class="num">${amount(c.allocation, unit)}</td><td class="wrapcell"><mark>${esc(c.clause)}</mark></td></tr>`).join('')) : '') + '</section>';
}
export function walletPage(s: Snapshot, address: string, held: Holding[], networks: number) {
  const need = held.filter(h => h.waiting.length + h.outside.length), rest = held.filter(h => !need.includes(h));
  return page({ title: 'Your vaults', description: `The Morpho vaults (V2 and V1) held by ${address}, what each vault’s text promises, and what is waiting or lent outside it.` }, 'Your vaults', `<span class="address">${esc(address)}</span> · ${esc(freshness(s))}`,
    (held.length ? (need.length ? `<h2>Needs attention</h2>${need.map(holding).join('')}` : '<p class="meta">Nothing is waiting and nothing is lent outside a stated text.</p>') + (rest.length ? `<h2>${need.length ? 'Other vaults' : 'All vaults'}</h2>${rest.map(holding).join('')}` : '') + resultNote
      : empty(`This address holds no Morpho vault on the ${networks} networks Proviso reads.`)) + '<p class="meta below">Holdings are read from Morpho when you open this page and are not stored.</p>');
}
// A rule typed beside the search rides along: it fills the rule field here, and every result link runs the check with it.
export function searchPage(s: Snapshot, query: string, matches = search(s, query), rule = '') {
  const then = rule ? `?check=1&policy=${encodeURIComponent(rule)}` : '';
  return page('Find a vault', 'Find a vault', query ? `${matches.length} matches for “${esc(query)}”` : 'Search the tracked vaults, or enter a full address for a live check or a wallet.',
    `<form class="search search-page" action="/search" role="search"><label for="q">Vault name or wallet address</label><div class="search-field"><input id="q" name="q" value="${esc(query)}" autocomplete="off" spellcheck="false"><button class="btn primary">Search</button></div><label for="policy">Your rule, optional</label><input class="rule" id="policy" name="policy" maxlength="400" value="${esc(rule)}" placeholder="Only Bitcoin wrappers and staked ETH." autocomplete="off"><span class="searching" role="status" aria-live="polite"></span></form>${matches.length ? table('Matching vaults', ['Vault', 'Network', 'Curator', 'Asset'], matches.map(v => `<tr><td><a href="${vaultPath(v)}${then}">${esc(v.name)}</a><span class="meta mono">${esc(short(v.address))}</span></td><td>${esc(v.network)}</td><td>${esc(v.curator || 'Not named')}</td><td>${esc(v.asset)}</td></tr>`).join('')) : query ? empty('No matching tracked vault. Try a name or a full 0x address.') : ''}`);
}
export function docsPage() {
  return page({ title: 'Docs', description: 'How Proviso decides: one rule, three results, its limits, and how to verify the record.' }, 'What Proviso checks', 'One rule, a dated result, and what happened after the wait.', `<div class="doc-layout"><nav class="doc-nav" aria-label="On this page"><a href="#rule">The rule</a><a href="#results">Three results</a><a href="#limits">Limits</a><a href="/api">API</a><a href="#verify">Verify</a><a href="#privacy">Privacy and terms</a></nav><div class="prose"><h2 id="rule">The rule</h2><p>Whoever runs a vault can raise its cap on a token, the limit on how much it may lend against that token, but each raise waits before it takes effect. For each queued collateral cap increase, compare the token with the categorical terms in the vault’s published text. SERV extracts named issuers, token lists and asset classes; code accepts only exact quotes and makes the comparison using token facts keyed by chain and address.</p><p>Proviso tracks Morpho Vault V2s with at least $500k and published text. The watcher reads about every 15 minutes, records each result once, and follows recorded changes after their wait ends. Live checks can read smaller vaults and add no verdict to the record.</p><h2 id="results">Three results</h2><dl><dt class="r-out">Outside</dt><dd>The token is outside the stated text: every quoted limit says outside, or the text rules the token out, as in “never accept AERO”.</dd><dt class="r-in">Within</dt><dd>The token fits at least one quoted term, and no exclusion or condition in the text stands against it.</dd><dt class="r-none">No call</dt><dd>No categorical term, an unidentified token, or a term the code cannot test. Soft words such as “blue chip” are not categorical terms, and a term joined to them by “and” or “or”, as in “blue chip crypto and RWA”, never gives Outside. Nor does a term the text gives as an example, after “including” or “such as”.</dd></dl><p>${permission}</p><p>The vault page and the paid check also compare each collateral the vault lends against now, the same way. That comparison changes with every read and is not added to the record.</p><p>${answerRule}</p><p>${ruleWords}</p><h2 id="limits">Limits</h2><ul><li>The watcher records collateral cap increases on Morpho Vault V2. A live check also reads Vault V1, and is never recorded. Changes to the length of the wait, and gate, adapter and penalty changes, are ignored, and a go ahead says nothing about them. Collateral with under 0.001% of the vault lent against it is left out as dust, and the check names it. If Morpho’s reply is incomplete, the check fails or gives No call; missing data is never read as an empty vault. An exclusion or condition Proviso knows it cannot read (“except”, “must”) gives No call; one worded another way may not be noticed, so write a rule as a plain list.</li><li>A change first seen after its wait ends gets no recorded verdict, even if still queued. Changes recorded before the deadline keep being followed.</li><li>Asset-class terms are compared with the token’s CoinGecko categories, which the watcher buys through Kite Passport for vaults it tracks. A class the facts file doesn’t map, a token CoinGecko doesn’t list, or a token whose categories don’t place it gives No call. A missing category is not evidence: categories put a token outside only when they place it in another class the facts file maps, and never outside a real-world-asset term, since CoinGecko files some, such as reUSD, as stablecoins. “Staked ETH” is decided from the facts file, not from categories: CoinGecko’s staking categories don’t say which asset is staked.</li><li>The facts file is small: Coinbase wrappers, two tokens named AERO, VVV, and a few common tokens by their CoinGecko id (WBTC, wstETH, weETH, WETH, kBTC). A bought CoinGecko record can also place a token within a token list, by the symbol CoinGecko gives that address, or within an issuer term, when its homepage is on the issuer’s own domain. A record never puts a token outside. Other tokens give No call. A changed facts hash can produce a new verdict for a queued change.</li><li>K3’s queued AERO is <span class="address">0x3f5bF3EdAc59d650D8fDf9657a71F2f904A3a4Ee</span>, which CoinGecko lists as Aero (id <code>aero</code>), not Aerodrome Finance’s AERO at <span class="address">0x940181a94A35A4569E4529A3CDfB74e38FD98631</span>. The result says only that it is not a Coinbase wrapper.</li><li>Matching uses the token address. A familiar symbol at a different address gives No call.</li><li>Model extractions can vary, so each text is read two or three times and only terms two reads agree on are kept. Stored terms are reused; a new rule version extracts again.</li><li>Texts are pinned from the first read. There is no earlier history; changing a text does not rewrite old results.</li><li>The record is a local, unsigned hash-linked file. Its holder can rewrite it. An independently retained head hash detects later changes to the covered entries; the timestamp below covers the named snapshot only.</li><li>A failed SERV request or a non-JSON reply records nothing. The watcher tries again on its next run.</li><li>A result compares words with a token list. It says nothing about intent, risk or loss. Proviso holds no deposits and gives no advice.</li></ul><h2 id="api">API</h2><p>${priceLine('the website')}</p><p>The paid check, the free record and the MCP server have their own page: <a href="/api">API</a>.</p><h2 id="privacy">Privacy and terms</h2><p>Proviso has no accounts and sets no cookies. For each paid check, the server logs the vault checked, the paying wallet address and the settlement transaction; the address and the transaction are already public on-chain. Cloudflare and the server see each request’s IP address, as for any website. Wallet lookups are read from Morpho when you ask and are not stored or logged. Token logos load from Morpho’s image server. Proviso keeps no other personal data.</p><p>A paid check returns Proviso’s comparison at that moment, as this page describes it. The payment settles only once the check is ready; any other reply costs nothing. Results compare a vault’s words with a token list. They are not advice, Proviso holds no deposits, and the service runs as is, without a promise that it is always available or complete.</p><h2 id="verify">Verify the record</h2><p>Download <a href="/history.jsonl">history.jsonl</a>, then run the verifier from the project folder:</p><pre>node src/verify.ts history.jsonl</pre><p>It recomputes every entry’s hash and checks the link to the previous entry. Compare the resulting head with a copy kept independently.</p><p>Live counts are at <a href="/api/stats">/api/stats</a>.</p><p>The head hash at 3 Nov 2026, 17:38 UTC is anchored in Bitcoin block 974419, mined 3 Nov 2026, 17:54 UTC. Download the <a href="/proofs/record-head-bd4507cb.ots">OpenTimestamps file</a> and the <a href="/proofs/record-2026-11-03.jsonl">record at that time</a>, and verify the timestamp locally; this page does not check Bitcoin.</p><pre>node src/verify.ts record-2026-11-03.jsonl
ots verify -d bd4507cb23920f77b24f986f43f444071d10a14e40bbb7bb9cf1b9b72693fcf8 record-head-bd4507cb.ots</pre></div></div>`);
}

// Real replies kept as examples: a 402, a 400 and a 200 for RockawayX USPC ecosystem vault, the first settled payment,
// and the exact error bodies src/api.ts sends.
const apiExamples = JSON.parse(readFileSync('web/api-examples.json', 'utf8'));
const MCP_URL = `${BASE}/mcp`;

// Colours JSON and shell for the code panels. Text is escaped piece by piece; spans only wrap tokens.
function highlight(text: string, lang: 'json' | 'shell') {
  const re = lang === 'json' ? /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?\b)/g
    : /('[^']*'|"(?:\\.|[^"\\])*")|((?<=^|\s)--?[A-Za-z][\w-]*)|(https?:\/\/[^\s'"]+)|^([a-z][\w./-]*)/gm;
  let out = '', at = 0;
  for (const m of text.matchAll(re)) {
    out += esc(text.slice(at, m.index));
    const cls = lang === 'json' ? (m[1] ? (m[2] ? 'k' : 's') : m[3] ? 'b' : 'n') : m[1] ? 's' : m[2] ? 'f' : m[3] ? 'u' : 'c';
    out += lang === 'json' && m[2] ? `<span class="k">${esc(m[1])}</span>${esc(m[2])}` : `<span class="${cls}">${esc(m[0])}</span>`;
    at = m.index! + m[0].length;
  }
  return out + esc(text.slice(at));
}
type Tab = { name: string; body: string; icon?: string; cls?: string };
// Tabs that work without script: the first panel shows, and app.js switches them. Icons are masks, so they take the text colour.
function tabs(id: string, label: string, items: Tab[], extra = '') {
  return `<div role="tablist" aria-label="${esc(label)}">${items.map((t, i) => `<button type="button" role="tab" id="${id}-t${i}" aria-controls="${id}-p${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}"${t.cls ? ` class="${t.cls}"` : ''}>${t.icon ? `<span class="client-icon" style="--icon: url(/media/clients/${t.icon}.svg)" aria-hidden="true"></span>` : ''}${esc(t.name)}</button>`).join('')}</div>${extra}`;
}
const panels = (id: string, items: Tab[]) => items.map((t, i) => `<div role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-t${i}" tabindex="0"${i ? ' hidden' : ''}>${t.body}</div>`).join('');
const pre = (body: string, lang: 'json' | 'shell') => `<pre><code>${highlight(body, lang)}</code></pre>`;
// A dark code panel; with several tabs, Copy copies the one showing.
function codePanel(id: string, label: string, items: (Tab & { lang: 'json' | 'shell' })[]) {
  const shown = items.map(t => ({ ...t, body: pre(t.body, t.lang) }));
  return `<figure class="code-panel" data-tabs>${items.length > 1 ? `<figcaption>${tabs(id, label, shown, '<button type="button" class="copy" data-copy>Copy</button>')}</figcaption>${panels(id, shown)}`
    : `<figcaption><span>${esc(label)}</span><button type="button" class="copy" data-copy>Copy</button></figcaption>${shown[0].body}`}</figure>`;
}
const clientSteps = (url: string) => {
  const cmd = (lang: 'json' | 'shell', body: string) => `<div class="code-panel"><div class="code-line">${pre(body, lang)}<button type="button" class="copy" data-copy>Copy</button></div></div>`;
  return [
    { name: 'Claude Code', icon: 'claude-code', body: `<p>Run in a terminal, then restart Claude Code.</p>${cmd('shell', `claude mcp add --transport http proviso ${url}`)}` },
    { name: 'Codex', icon: 'codex', body: `<p>Run in a terminal. Codex picks it up in its next session.</p>${cmd('shell', `codex mcp add proviso --url ${url}`)}` },
    { name: 'Cursor', icon: 'cursor', body: `<p>Add it to <code>~/.cursor/mcp.json</code>, or to <code>.cursor/mcp.json</code> in a project.</p>${cmd('json', JSON.stringify({ mcpServers: { proviso: { url } } }, null, 2))}` },
    { name: 'VS Code', body: `<p>Run in a terminal, or add the same entry to <code>.vscode/mcp.json</code> under <code>servers</code>.</p>${cmd('shell', `code --add-mcp '${JSON.stringify({ name: 'proviso', type: 'http', url })}'`)}` },
    { name: 'Gemini CLI', icon: 'gemini', body: `<p>Run in a terminal.</p>${cmd('shell', `gemini mcp add --transport http proviso ${url}`)}` },
    { name: 'Other clients', body: `<p>Any MCP client that speaks Streamable HTTP can connect to the server URL. Proviso needs no key and no sign-up.</p>${cmd('shell', url)}` },
  ];
};
// The home page's install bar: the three clients most people use, and a link to the rest.
export function connectBar() {
  const steps = clientSteps(MCP_URL).filter(t => ['Claude Code', 'Codex', 'Cursor'].includes(t.name))
    .map(t => ({ ...t, body: t.body.replace(/<p>.*?<\/p>/, '') }));
  return `<section class="connect-bar" data-tabs aria-label="Connect your agent"><div class="bar-head">${tabs('home-connect', 'Agent', steps)}<a href="/api#connect">All clients</a></div>${panels('home-connect', steps)}</section>`;
}
const toolRows: [string, string, string][] = [
  ['queued_now', 'Every queued collateral cap increase Proviso follows, soonest first, with its result and what happened after the wait.', 'What is queued on Morpho right now, and is any of it outside its vault’s text?'],
  ['search_vaults', 'Finds tracked vaults by name or address. “K3” also finds “К3”.', 'Find the RockawayX USPC vault.'],
  ['vault', 'One vault: its text, the terms SERV pulled out, queued changes, caps, what it lends against and its history.', 'What does RockawayX USPC ecosystem vault lend against, and does it match its text?'],
  ['wallet', 'The Morpho vaults (V2 and V1) a wallet holds, with what each vault’s text promises, changes still waiting and anything lent outside it.', 'What do the vaults in my wallet 0x… promise, and is anything queued?'],
  ['check_result', 'One recorded result by its hash: the clause, token, transaction, how it was decided, and what happened after.', 'Show me the recorded K3 check for VVV and what happened after the wait.'],
  ['deposit_check', 'One answer before you deposit: HOLD if anything queued or lent now is outside the vault’s text, NO CALL if a token can’t be placed against it, otherwise GO AHEAD. One run per vault per minute.', 'Should my agent deposit into K3 cbMaxxxing USDC?'],
  ['live_check', 'Checks one vault now, step by step, without recording it. One run per vault per minute.', 'Check K3 cbMaxxxing USDC now.'],
];
export function apiPage() {
  const { required, reply, settled, errors, policy } = apiExamples, v = reply.vault;
  const request = `curl -i -X POST ${BASE}/api/check \\\n  -H 'content-type: application/json' \\\n  -d '{"chain": "${v.chain.toLowerCase()}", "address": "${v.address}"}'`;
  const ruled = `curl -i -X POST ${BASE}/api/check \\\n  -H 'content-type: application/json' \\\n  -d '${JSON.stringify(policy.request)}'`;
  const cli = `export PROVISO_URL=${BASE}\nnode bin/proviso.ts pay ${v.address} --chain ${v.chain.toLowerCase()}`;
  const json = (o: unknown) => JSON.stringify(o, null, 2);
  const steps = clientSteps(MCP_URL);
  const chains = Object.entries(CHAINS).map(([id, name]) => `${esc(name.toLowerCase())} (${id})`).join(', ');
  const params = [['chain', 'string or integer', `Morpho’s name for the network, or the chain id: ${chains}`], ['address', 'string', 'The vault’s 0x address']]
    .map(([n, t, d]) => `<div><dt><code class="param">${n}</code><span class="type">${t}</span><span class="req">required</span></dt><dd>${d}</dd></div>`).join('')
    + `<div><dt><code class="param">policy</code><span class="type">string</span></dt><dd>Your own rule in plain words, at most 400 characters, such as “Only Bitcoin wrappers and staked ETH”. Optional.</dd></div>`;
  return page({ title: 'API', description: 'Connect any MCP client to Proviso with no key, or pay $0.02 a check over x402.' }, 'Connect your agent to Proviso', priceLine('the website'), `<div class="doc-layout"><nav class="doc-nav" aria-label="On this page"><a href="#connect">Connect</a><a href="#tools">Tools</a><a href="#check"><span class="method post">POST</span> Paid check</a><a href="#record"><span class="method get">GET</span> Record</a><a href="#llms"><span class="method get">GET</span> llms.txt</a></nav><div class="api-doc">
  <section id="connect"><h2>Connect</h2><p>Proviso is an MCP server. Add it to your agent and ask about any Morpho vault in plain words. No key, no sign-up.</p>${codePanel('url', 'Server URL', [{ name: 'Server URL', body: MCP_URL, lang: 'shell' }])}
  <div class="clients" data-tabs>${tabs('clients', 'Agent', steps)}${panels('clients', steps)}</div></section>
  <section id="tools"><h2>Tools</h2><p>Your agent picks the tool. These are the questions each one answers.</p>${table('MCP tools', ['Tool', 'What it does', 'Try asking'], toolRows.map(([n, d, q]) => `<tr><td><code class="param">${n}</code></td><td>${esc(d)}</td><td class="ask">“${esc(q)}”</td></tr>`).join(''))}</section>
  <section class="api-row" id="check"><div class="prose"><h2>Paid check</h2><p class="endpoint"><span class="method post">POST</span> /api/check</p><p class="meta">${BASE}</p><p>Checks one vault live: every queued collateral cap increase, and every collateral it lends against now, each against the vault’s own text. $0.02 a check. <code>/v1/check</code> is an alias.</p><h3>What paying buys</h3><p>${Date.now() < Date.parse(FREE_UNTIL) ? `Until ${freeDay} the MCP tools give the same answer free, from the records Proviso already holds and within a shared limit on model calls. From then, a live check asked by an agent is a paid check.` : `Since ${freeDay} a live check asked by an agent is a paid check. The tools that read the record stay free.`} When a vault’s text or your rule names a term the token list can’t place a token against, the answer needs that token’s CoinGecko record, and the watcher buys records only for the vaults it tracks. A paid check buys a missing record on the spot through Kite Passport, $0.005 from x402atlas paid by Proviso, at most three a check, and lists each one in <code>purchases</code> with its settlement transaction. Each record is kept, so it is bought once; a failed purchase stores nothing, and the token is judged without a record. A paid check also has no limit on model calls and no one-run-a-minute limit.</p><h3>Body</h3><dl class="params">${params}</dl><p class="meta">The MCP tools and the vault page’s check name a vault the same way. The older spellings <code>chainId</code> and <code>vault</code> are still accepted.</p><h3>Payment</h3><ol class="numbered"><li>Send the request with no payment. The reply is 402. Its body, and the <code>PAYMENT-REQUIRED</code> header as base64 of the same JSON, list the ways to pay in <code>accepts</code>: 20000 units (0.02) of USDC on Base or of USDC.e on the Kite chain, each with <code>scheme</code> “exact”, <code>asset</code>, <code>payTo</code>, <code>maxTimeoutSeconds</code> and the token’s EIP-712 name and version in <code>extra</code>.</li><li>Pick one and sign an x402 v2 “exact” payment for it with any x402 client: a transfer authorization of that amount to <code>payTo</code>. Send the same request again with the payment payload, as base64 JSON, in the <code>PAYMENT-SIGNATURE</code> header (<code>X-PAYMENT</code> is read too). Proviso reads <code>accepted.network</code> in the payload to choose the way to pay, and the facilitator verifies it.</li><li>Proviso runs the check and settles the payment only once the check is ready. A 200 carries the settlement in the <code>PAYMENT-RESPONSE</code> header, as base64 JSON.</li></ol><p>A reply other than 200 takes no payment. If the connection drops while a payment settles, look for the transfer on chain before you pay again. The first paid check settled on 6 Nov 2026 in Base transaction <a class="hash" href="https://basescan.org/tx/${settled.transaction}">${short(settled.transaction)}</a>. The same check is on OpenServ’s x402 Agent Market as <a href="https://platform.openserv.ai/workspace/paywall/08aad2b0042a454f842a1975bcf9fcbf">Proviso vault check</a>, $0.02. Any x402 client can pay.</p><p>${answerRule}</p><p>${ruleWords}</p><h3>Reply</h3>${table('Reply fields', ['Field', 'Meaning'], [['answer', '<code>HOLD</code>, <code>NO CALL</code> or <code>GO AHEAD</code>, as above'], ['purchases', 'Each CoinGecko record this check bought through Kite Passport: <code>token</code>, <code>amount</code> in USDC’s smallest unit, <code>network</code> and <code>tx</code>. Empty when it bought none'], ['message', 'The answer in one sentence'], ['reasons', 'One line per token, plus the wait'], ['wait', 'Seconds a cap increase waits before it can take effect'], ['through', 'Other vaults it lends through, if any'], ['vault', 'Name, address, chain, curator, asset, and the text Morpho publishes'], ['textHash, pinnedAt', 'SHA-256 of that text, and when Proviso first saw it'], ['steps', 'Every step in order, with who did it: Code, SERV or Kite. A record this check bought says so'], ['results', 'One item per queued collateral cap increase, with its verdict and quoted clause'], ['permitted', 'Each collateral with a cap in effect and nothing lent, with its verdict'], ['lent', 'Each collateral lent against now, with its verdict and the amount in the asset’s smallest unit'], ['policy', 'Your rule as sent, its SHA-256, and the terms SERV pulled out of it; <code>terms</code> is null if it could not be read yet. Null without a rule'], ['mine', 'On each item in <code>results</code>, <code>permitted</code> and <code>lent</code>, with a rule: <code>verdict</code>, <code>clause</code> and <code>reason</code> against your rule. The item’s own <code>verdict</code> stays the result against the vault’s text'], ['model, ruleVersion, modelCalls', 'The SERV model, the rules that compared, and how many model calls this check made']].map(([f, m]) => `<tr><td><code class="param">${f}</code></td><td>${m}</td></tr>`).join(''))}<p>A verdict is <code>outside</code>, <code>within</code> or <code>no_call</code>. ${permission}</p></div>
  <div class="api-code">${codePanel('req', 'Request', [{ name: 'cURL', body: request, lang: 'shell' }, { name: 'With a rule', body: ruled, lang: 'shell' }, { name: 'Command line', body: cli, lang: 'shell' }])}${codePanel('res', 'Reply', [
    { name: '200', cls: 'ok', body: json(reply), lang: 'json' }, { name: '200 with a rule', cls: 'ok', body: json(policy.reply), lang: 'json' }, { name: '402', body: json(required), lang: 'json' }, ...['400', '404', '502', '503'].map(c => ({ name: c, body: json(errors[c]), lang: 'json' as const }))])}${codePanel('settle', 'PAYMENT-RESPONSE header, decoded', [{ name: 'settled', body: json(settled), lang: 'json' }])}</div></section>
  <section class="api-row" id="record"><div class="prose"><h2>Record</h2><p class="endpoint"><span class="method get">GET</span> /history.jsonl</p><p>The whole hash-linked record, free: every result, every outcome after the wait, each linked to the one before. <a href="/docs#verify">Verify it</a>.</p></div><div class="api-code">${codePanel('rec', 'Download', [{ name: 'curl', body: `curl -O ${BASE}/history.jsonl`, lang: 'shell' }])}</div></section>
  <section class="api-row" id="llms"><div class="prose"><h2>For agents</h2><p class="endpoint"><span class="method get">GET</span> /llms.txt</p><p>Everything on this page in one plain-text file, for an agent to read before it calls Proviso.</p></div><div class="api-code">${codePanel('llm', 'Read it', [{ name: 'curl', body: `curl ${BASE}/llms.txt`, lang: 'shell' }])}</div></section>
  </div></div>`);
}
