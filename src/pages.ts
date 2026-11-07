import { readFileSync } from 'node:fs';
import { search, vkey, lentNow } from './data.ts';
import type { Snapshot, Result, VaultMeta, Rules, CapNow } from './data.ts';
import type { LiveCheck, Step } from './check.ts';

export const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (s: string) => `${s.slice(0, 8)}…${s.slice(-6)}`;
export const network = (s: string) => s.toLowerCase();
export const vaultPath = (v: { network: string; address: string }) => `/vaults/${encodeURIComponent(network(v.network))}/${encodeURIComponent(v.address)}`;
const resultPath = (r: Result) => `/checks/${encodeURIComponent(r.hash)}`;
const vaultLink = (v: VaultMeta) => `<a href="${vaultPath(v)}">${esc(v.name)}</a>`;
const metaFor = (r: Result): VaultMeta => r.meta ?? { chain: r.chainId, network: r.chain, address: r.vault.address, name: r.vault.name, curator: r.curator, asset: '', decimals: 0 };
const EXPLORERS: Record<string, string> = { base: 'https://basescan.org', ethereum: 'https://etherscan.io', katana: 'https://katanascan.com' };
const words = { outside: ['Outside', 'r-out'], within: ['Within', 'r-in'], no_call: ['No call', 'r-none'] };
const states: Record<string, string> = { waiting: 'Waiting', can_take_effect: 'Can take effect', took_effect: 'Took effect', withdrawn: 'Withdrawn' };
const permission = 'A queued cap is permission to lend, not an allocation.';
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
const freshness = (s: Snapshot) => !s.run ? 'First read pending' : Date.now() - Date.parse(s.run.at) > 40 * 60_000 ? `Read overdue · last good read ${day(s.run.at)}` : `${s.run.vaults} vaults read ${day(s.run.at)}`;
const nav = `<header class="top"><a class="word" href="/" aria-label="Proviso home"><span class="logo" aria-hidden="true">P</span>Proviso</a><nav aria-label="Main"><a href="/#queued">Queued now</a><a href="/history">History</a><a href="/docs">Docs</a></nav><a class="api" href="/docs#api">Use the API</a></header>`;
const footer = `<div class="wrap"><footer><span>Proviso compares a vault’s words with a token list. It moves no money and gives no advice.</span><span><a href="/history">History</a> · <a href="/docs">Docs</a></span></footer></div>`;
function page(title: string, heading: string, sub: string, content: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Proviso</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="/app.css"><script src="/app.js" defer></script></head><body><a class="skip" href="#content">Skip to content</a><div class="dusk">${nav}<div class="wrap page-head"><h1>${heading}</h1>${sub ? `<p>${sub}</p>` : ''}</div></div><div class="light-surface"><div class="river-light" aria-hidden="true"><canvas></canvas></div><main class="wrap page-content" id="content">${content}</main>${footer}</div></body></html>`;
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
    out += esc(text.slice(start, match.index)) + `<mark class="clause"><span aria-hidden="true" class="clause-ink"></span>${esc(match[0])}</mark>`;
    start = match.index! + match[0].length;
  }
  return out + esc(text.slice(start));
}
function terms(rules?: Rules) {
  if (!rules) return `<p class="meta below">Terms unavailable. No stored extraction for this text.</p>`;
  if (!rules.rules.length) return `<p class="meta below">SERV found no categorical term in this text.</p>`;
  return `<ul class="terms">${rules.rules.map(r => `<li><mark>${esc(r.quote)}</mark> — ${esc(r.kind === 'issuer' ? `issuer: ${r.issuer}` : r.kind === 'token_list' ? `tokens: ${(Array.isArray(r.tokens) ? r.tokens : []).join(', ')}` : `asset class: ${r.asset_class}`)}</li>`).join('')}</ul><p class="meta below">SERV · ${esc(rules.model)} · extracted ${day(rules.at)}</p>`;
}
const countdown = (r: Pick<Result, 'validFrom' | 'state'>) => r.state === 'waiting' || r.state === 'can_take_effect' ? `<span data-at="${esc(r.validFrom)}">${until(r.validFrom)}</span><span class="meta">${day(r.validFrom)}</span>` : state(r.state);
function resultRows(rows: Result[], includeVault = false) {
  return rows.map(r => `<tr><td>${countdown(r)}</td>${includeVault ? `<td>${vaultLink(metaFor(r))}<span class="meta">${esc(r.chain)}</span></td><td>${esc(r.curator || 'Not named')}</td>` : ''}<td><a href="${resultPath(r)}">${esc(r.token.symbol)}</a></td><td class="num">${capAmount(r, r.meta)}</td><td>${word(r)}</td><td class="wrapcell">${r.clause ? `<mark>${esc(r.clause)}</mark>` : `<span class="r-none">${esc(titleCase(r.reason))}</span>`}</td></tr>`).join('');
}
function sentence(r: Pick<Result, 'verdict' | 'token' | 'reason'>, v: VaultMeta) {
  return r.verdict === 'no_call' ? `${word(r)} on ${esc(r.token.symbol)} in ${vaultLink(v)}` : `${esc(r.token.symbol)} is <span class="${words[r.verdict][1]}">${r.verdict === 'outside' ? 'outside' : 'within'} the stated text</span> of ${vaultLink(v)}`;
}
// The record head of 3 Nov 2026, 17:38 UTC is in Bitcoin block 974419, so every result recorded before it is covered.
const ANCHOR = { before: '2026-11-03T17:38:00Z', block: 974419, mined: '2026-11-03T17:54:00Z', file: '/proofs/record-head-bd4507cb.ots' };
function story(r: Result, v: VaultMeta) {
  const end = r.outcomes.findLast(o => o.state === 'took_effect' || o.state === 'withdrawn');
  return `<ol class="timeline"><li><span class="t">${day(r.at)}</span><a href="${resultPath(r)}">Recorded ${word(r)}</a></li>${Date.parse(r.at) <= Date.parse(ANCHOR.before) ? `<li><span class="t">${day(ANCHOR.mined)}</span><a href="${ANCHOR.file}">In Bitcoin block ${ANCHOR.block}</a></li>` : ''}<li><span class="t">${day(r.validFrom)}</span>${r.state === 'waiting' ? `Can take effect · <span data-at="${esc(r.validFrom)}">${until(r.validFrom)}</span>` : 'The wait ended'}</li>${end ? `<li><span class="t">${day(end.at)}</span>${state(end.state)}${end.state === 'took_effect' && end.cap ? ` · cap ${amount(end.cap.absolute, v)}` : ''}</li>` : ''}</ol>`;
}
function lead(r: Result | undefined, s: Snapshot) {
  if (!r) return empty(s.run ? 'No Outside result recorded. The queue below includes every recorded result.' : 'First read pending. Results will appear after Morpho has been read.');
  const v = metaFor(r), text = s.texts.get(vkey(r.chainId, r.vault.address))?.find(t => t.hash === r.textHash)?.text;
  const cap = s.caps.get(vkey(r.chainId, r.vault.address))?.find(c => c.kind === 'Collateral' && c.tokenAddress.toLowerCase() === r.token.address.toLowerCase());
  return `<article class="lead"><div class="says"><h2 class="big">${sentence(r, v)}</h2><p class="stated">${text ? `“${marked(text, r.clause.split(' | '))}”` : 'Stated text unavailable.'}</p><p class="meta src">The vault’s text on Morpho · sha256 ${esc(r.textHash.slice(0, 12))}</p></div><div class="queued">${story(r, v)}<dl class="facts"><dt>Collateral</dt><dd><a href="${resultPath(r)}">${esc(r.token.symbol)}</a> <code>${esc(short(r.token.address))}</code>, ${esc(r.chain)}</dd><dt>Queued cap</dt><dd class="mono">${capAmount(r, v)}</dd><dt>Cap at last read</dt><dd>${cap ? amount(cap.absolute, v) : s.caps.has(vkey(r.chainId, r.vault.address)) ? 'No collateral cap' : 'Not available'}</dd><dt>Lent against it</dt><dd>${cap ? amount(cap.allocation, v) : 'Not available'}</dd><dt>Curator</dt><dd>${esc(r.curator || 'Not named')}</dd></dl></div><div class="foot-line"><span>${permission}</span><a href="${resultPath(r)}">Open the check →</a></div></article>`;
}
const homeTemplate = readFileSync('web/home.html', 'utf8');
export function home(s: Snapshot) {
  const open = s.results.filter(r => !r.superseded && ['waiting', 'can_take_effect'].includes(r.state)).sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const done = s.results.filter(r => !r.superseded && ['took_effect', 'withdrawn'].includes(r.state)).reverse();
  const waiting = open.filter(r => r.state === 'waiting');
  const chips = ['К3 cbMaxxxing USDC', 'KPK USDC Prime', 'Yearn OG ETH'].flatMap(q => {
    const v = search(s, q)[0];
    return v ? [`<a class="chip" href="${vaultPath(v)}?check=1" data-check="${vaultPath(v)}" data-name="${esc(v.name)}">${esc(v.name)}</a>`] : [];
  }).join('');
  const fill: Record<string, string> = { nav, footer, chips, readAt: esc(freshness(s)), lead: lead(open.find(r => r.verdict === 'outside') ?? done.find(r => r.verdict === 'outside'), s),
    lent: lentOutside(s), rows: waiting.length ? resultRows(waiting, true) : '<tr><td colspan="7">No queued change is waiting.</td></tr>', queuedMeta: `${waiting.length} changes in ${new Set(waiting.map(r => vkey(r.chainId, r.vault.address))).size} vaults · ${esc(freshness(s))}`,
    after: done.length ? `<div class="tbl-head"><h2>After the wait</h2></div>${historyTable(s, s.entries.filter(e => e.entry.kind === 'outcome').slice().reverse())}${resultNote}` : '' };
  return homeTemplate.replace(/{{(\w+)}}/g, (_, k) => fill[k] ?? '');
}
function storedSteps(r: Result, rules?: Rules): Step[] {
  return [
    { label: 'Read the vault’s text and queue', by: 'Code', detail: `Morpho · recorded ${day(r.at)}` },
    { label: 'Pinned the text', by: 'Code', detail: `sha256 ${r.textHash}` },
    { label: 'Pulled out the terms', by: 'SERV', detail: rules ? `${rules.rules.length} ${rules.rules.length === 1 ? 'term' : 'terms'} · ${rules.model} · ${rules.usage?.total_tokens ?? 'Unknown'} tokens · extracted ${day(rules.at)}` : 'Stored extraction unavailable' },
    { label: 'Checked exact quotes', by: 'Code', detail: rules ? `${rules.rules.length} accepted; ${rules.dropped.length} dropped` : 'Extraction details unavailable' },
    { label: 'Identified the token by chain and address', by: 'Code', detail: `Facts file ${r.facts}` },
    ...(r.categories ? [{ label: `Read ${r.token.symbol}’s CoinGecko categories`, by: 'Kite' as const,
      detail: r.categories.coinId ? `${r.categories.list.join(', ') || 'No categories'} · bought through Kite Passport ${day(r.categories.at)}${r.categories.tx ? ` · Base tx ${r.categories.tx}` : ''}`
        : `Not listed on CoinGecko · looked up ${day(r.categories.at)}` }] : []),
    { label: `Compared ${r.token.symbol}`, by: 'Code', detail: `${titleCase(r.reason)} · rule version ${r.ruleVersion}. The model does not give the result.` },
  ];
}
function stepTable(steps: Step[]) {
  return table('Check steps', ['Step', 'Done by'], steps.map(step => `<tr><td>${esc(step.label)}<span class="meta">${esc(step.detail)}</span></td><td>${esc(step.by)}</td></tr>`).join(''), 'class="steps-table"');
}
function liveMarkup(live: LiveCheck, v: VaultMeta, s: Snapshot) {
  return `<h2>Live check · ${day(live.at)}</h2>${stepTable(live.steps)}<div class="run-result"><div class="result-words">${live.results.map(r => `<span>${esc(r.token.symbol)} <strong class="${words[r.verdict][1]}">${words[r.verdict][0]}</strong></span>`).join('')}</div>${live.results.length ? live.results.map(r => {
    const saved = s.results.findLast(x => vkey(x.chainId, x.vault.address) === vkey(v.chain, v.address) && x.tx === r.tx && x.token.address.toLowerCase() === r.token.address.toLowerCase() && x.textHash === live.textHash && x.verdict === r.verdict);
    return `<p>${esc(r.statement)} ${saved ? `<a href="${resultPath(saved)}">Open recorded ${esc(r.token.symbol)} check</a>` : 'Not recorded by this check.'}</p>`;
  }).join('') : '<p>No queued collateral cap increases.</p>'}${live.results.length ? '' : `<p>${permission}</p>`}${live.lent.filter(l => l.verdict === 'outside').map(l => `<p>${amount(l.allocation, v)} is lent against ${esc(l.token.symbol)}, outside the stated text: “${esc(l.clause)}”.</p>`).join('')}<p class="meta">This check did not add a result to the record.</p><a href="${vaultPath(v)}">Open the vault →</a></div>`;
}
function capsTable(v: VaultMeta, s: Snapshot) {
  const caps = s.caps.get(vkey(v.chain, v.address));
  if (!caps) return empty('Caps unavailable. No cap snapshot has been stored for this vault.');
  const collateral = lentNow(s, v.chain, v.address).sort((a, b) => Number(b.allocation) - Number(a.allocation) || a.token.localeCompare(b.token));
  const other = caps.filter(c => c.kind.toLowerCase() !== 'collateral');
  return (collateral.length ? table('Collateral caps', ['Collateral', 'Cap', 'Lent against it', 'Result'], collateral.map(c => `<tr><td>${esc(c.token || 'Unnamed token')}<span class="meta">${esc(short(c.tokenAddress))}</span></td><td class="num">${amount(c.absolute, v)}<span class="meta">${(Number(c.relative) / 1e16).toLocaleString('en-US')}% of vault</span></td><td class="num">${amount(c.allocation, v)}</td><td class="wrapcell">${word(c)}<span class="meta">${c.verdict !== 'no_call' ? `“${esc(c.clause)}”` : esc(titleCase(c.reason))}</span></td></tr>`).join('')) : empty('No collateral-type caps in the stored snapshot.')) + `<p class="meta below">Compared with the latest text at each read, and not added to the record. ${other.length} additional market or adapter caps. ${s.run ? `Last completed watcher read ${day(s.run.at)}.` : 'Read time unavailable.'}</p>`;
}
// Every tracked vault lending against collateral outside its stated text at the last read, largest first.
// ponytail: less than one unit of the vault's asset is left out as dust; amounts in different assets are sorted as plain numbers.
function lentOutside(s: Snapshot) {
  const rows = [...s.vaults.values()].flatMap(v => lentNow(s, v.chain, v.address).filter(c => c.verdict === 'outside' && Number(c.allocation) >= 10 ** v.decimals).map(c => ({ v, c })))
    .sort((a, b) => Number(b.c.allocation) / 10 ** b.v.decimals - Number(a.c.allocation) / 10 ** a.v.decimals);
  if (!rows.length) return '';
  return `<div class="tbl-head" id="lent"><h2>Lent outside the stated text</h2><span class="meta">${esc(freshness(s))}</span></div>${table('Lent outside the stated text', ['Vault', 'Curator', 'Collateral', 'Lent against it', 'Stated term'], rows.map(({ v, c }) => `<tr><td>${vaultLink(v)}<span class="meta">${esc(v.network)}</span></td><td>${esc(v.curator || 'Not named')}</td><td>${esc(c.token)}</td><td class="num">${amount(c.allocation, v)}</td><td class="wrapcell"><mark>${esc(c.clause)}</mark></td></tr>`).join(''))}<p class="meta below">Outside means outside the stated text. Compared at the last read, and not added to the record.</p>`;
}
export function vaultPage(s: Snapshot, v: VaultMeta, live?: LiveCheck, failure?: string) {
  const key = vkey(v.chain, v.address), tracked = s.vaults.has(key), versions = s.texts.get(key) ?? [];
  const text = live?.vault ? live.vault.text : versions.at(-1)?.text;
  const textHash = live?.textHash || versions.at(-1)?.hash || '';
  const rules = s.rules.get(textHash), results = s.results.filter(r => vkey(r.chainId, r.vault.address) === key);
  const open = results.filter(r => !r.superseded && ['waiting', 'can_take_effect'].includes(r.state));
  const last = results.at(-1);
  const liveRows = live?.results.map(r => {
    const saved = results.findLast(x => x.tx === r.tx && x.token.address.toLowerCase() === r.token.address.toLowerCase() && x.textHash === live.textHash && x.verdict === r.verdict);
    return `<tr><td>${countdown(r)}</td><td>${saved ? `<a href="${resultPath(saved)}">${esc(r.token.symbol)}</a>` : esc(r.token.symbol)}</td><td class="num">${capAmount(r, v)}</td><td>${word(r)}</td><td class="wrapcell">${esc(r.clause || r.reason)}</td></tr>`;
  }).join('');
  return page(v.name, esc(v.name), `${esc(v.network)} · Curator ${esc(v.curator || 'not named')} · Lends ${esc(v.asset)} · <span title="${esc(v.address)}">${esc(short(v.address))}</span>`,
    `${!tracked ? `<div class="notice"><strong>Not tracked.</strong> This vault is not in Proviso’s tracked set: vaults under $500k or without published text are excluded. Nothing was recorded by this live check.</div>` : `<p class="meta">${esc(freshness(s))}</p>`}${failure ? `<div class="notice" role="status"><strong>Live check unavailable.</strong> ${esc(failure)} Stored data below keeps its original time.</div>` : ''}
    <div class="cols vault-layout"><div><section class="block vault-text"><h2>Stated text</h2><div class="panel">${text ? `<p class="stated">${marked(text, rules?.rules.map(r => r.quote) ?? last?.clause.split(' | ') ?? [])}</p>${terms(rules)}` : '<p class="stated">No published text.</p><p class="meta below">There is nothing to compare against.</p>'}</div>${textHash ? `<p class="meta below hash">sha256 ${esc(textHash)}</p>` : ''}</section>
    <section class="block vault-steps"><h2>${live ? 'Latest live check' : 'Last recorded check'}</h2><div class="actions"><a class="btn primary" href="${vaultPath(v)}?check=1" data-check="${vaultPath(v)}" data-name="${esc(v.name)}">Check again</a><span class="meta">One run per vault per minute</span></div><section class="live-panel" id="live-check" aria-label="Live check" ${live ? '' : 'hidden'}>${live ? liveMarkup(live, v, s) : ''}</section><p class="sr-only" role="status" aria-live="polite" id="check-status"></p>${!live ? last ? `<p class="meta">${day(last.at)} · ${word(last)} on ${esc(last.token.symbol)}</p>${stepTable(storedSteps(last, s.rules.get(last.textHash)))}${resultNote}` : empty('No recorded check. Check again to read the vault now.') : ''}</section>
    <section class="block vault-versions"><h2>Text versions</h2>${versions.length ? versions.slice().reverse().map((t, i) => `<details class="text-version"><summary>First seen ${day(t.firstSeen)} · <code>${esc(t.hash.slice(0, 12))}</code>${i === 0 ? ' · Latest' : ''}</summary><p class="hash">sha256 ${esc(t.hash)}</p><p>${esc(t.text)}</p></details>`).join('') : empty('No pinned text versions. This live check adds none.')}</section></div>
    <div><section class="block vault-queue"><h2>Queued</h2>${(live ? live.results.length : open.length) ? table('Queued collateral changes', ['Can take effect', 'Collateral', 'Queued cap', 'Result', 'Stated term'], live ? liveRows! : resultRows(open)) : empty(live ? 'No queued collateral cap increases at this read.' : 'No open recorded results. Check again for the current queue.')}${resultNote}${live ? `<p class="meta below">Live read ${day(live.at)}. Live results are not appended to the record.</p>` : ''}</section>
    <section class="block vault-caps"><h2>Caps now</h2>${capsTable(v, s)}</section>
    <section class="block vault-history"><h2>History</h2>${results.length ? historyTable(s, s.entries.filter(e => vkey(e.entry.chainId, e.entry.vault.address) === key).slice().reverse(), false) + resultNote : empty('No results recorded for this vault.')}</section></div></div>`);
}
export function checkPage(s: Snapshot, r: Result, queuedAt: string | null) {
  const v = metaFor(r), rules = s.rules.get(r.textHash), text = s.texts.get(vkey(r.chainId, r.vault.address))?.find(t => t.hash === r.textHash)?.text;
  const explorer = EXPLORERS[network(r.chain)];
  const final = r.outcomes.findLast(o => o.state === 'took_effect' || o.state === 'withdrawn');
  const timeline = `<ol class="timeline"><li><span class="t">${queuedAt ? day(queuedAt) : 'Queue time unavailable'}</span>Queued by ${esc(r.curator || 'an unnamed curator')}${queuedAt ? ' · transaction block time' : ' · see the transaction for its time'}</li><li><span class="t">${day(r.at)}</span>Recorded as ${word(r)}${r.verdict === 'outside' ? ' — outside the stated text' : ''}</li><li><span class="t">${day(r.validFrom)}</span>Can take effect${r.state === 'waiting' ? ` · <span data-at="${esc(r.validFrom)}">${until(r.validFrom)}</span>` : ''}</li>${r.outcomes.map(o => `<li id="outcome-${esc(o.hash)}"><span class="t">Seen ${day(o.at)}</span>${state(o.state)}${o.state === 'took_effect' ? ` · lent ${o.cap ? amount(o.cap.allocation, v) : 'amount unavailable'}` : ''}</li>`).join('')}${!final ? '<li><span class="t">Not recorded yet</span>Took effect or withdrawn</li>' : ''}</ol>`;
  return page(`${r.token.symbol}: ${words[r.verdict][0]}`, sentence(r, v), `Recorded ${day(r.at)} · ${esc(r.chain)} · Check ${esc(r.hash.slice(0, 12))}`,
    `<p class="meta">${permission}</p><div class="cols"><div><section class="block"><h2>Stated text</h2><div class="panel"><p class="stated">${text ? marked(text, r.clause.split(' | ')) : 'The original text is unavailable.'}</p><dl class="facts"><dt>Collateral</dt><dd>${esc(r.token.symbol)}<br><span class="address">${explorer ? `<a href="${explorer}/token/${encodeURIComponent(r.token.address)}">${esc(r.token.address)}</a>` : esc(r.token.address)}</span></dd><dt>Queued cap</dt><dd>${capAmount(r, v)}</dd><dt>Transaction</dt><dd class="hash">${explorer ? `<a href="${explorer}/tx/${encodeURIComponent(r.tx)}">${esc(r.tx)}</a>` : esc(r.tx)}</dd><dt>Queued</dt><dd>${queuedAt ? day(queuedAt) : 'Time unavailable from the transaction'}</dd><dt>Can take effect</dt><dd>${day(r.validFrom)}</dd><dt>Decision</dt><dd>${esc(titleCase(r.reason))}</dd></dl></div></section><section class="block"><h2>After the wait</h2>${timeline}<p class="below">Now: <strong>${state(r.state)}</strong></p></section></div>
    <div><section class="block"><h2>How it was decided</h2>${stepTable(storedSteps(r, rules))}<dl class="facts"><dt>Model</dt><dd>${esc(r.model)}</dd><dt>Rule version</dt><dd>${esc(r.ruleVersion)}</dd><dt>Text hash</dt><dd class="hash">${esc(r.textHash)}</dd><dt>Facts hash</dt><dd class="hash">${esc(r.facts)}</dd><dt>Token usage</dt><dd>${esc(rules?.usage?.total_tokens ?? 'Not recorded')} total tokens in the stored extraction</dd></dl></section><section class="block"><h2>In the history</h2><dl class="facts"><dt>This check</dt><dd class="hash">${esc(r.hash)}</dd><dt>Previous hash</dt><dd class="hash">${r.prev ? esc(r.prev) : 'First entry'}</dd></dl><p class="below"><a href="/history.jsonl">Download history.jsonl</a></p><pre>node src/verify.ts history.jsonl</pre><p class="meta">Checks every hash and its link to the previous entry.</p></section></div></div>`);
}
function historyTable(s: Snapshot, entries: Snapshot['entries'], includeVault = true) {
  const results = new Map(s.results.map(r => [r.hash, r]));
  return table('Recorded history', ['Recorded', ...(includeVault ? ['Vault'] : []), 'Collateral', 'Result or outcome', 'Check'], entries.map(({ hash, entry: e }) => {
    const r = results.get(e.kind === 'outcome' ? e.of : hash);
    const v = r ? metaFor(r) : { network: e.chain, address: e.vault.address, name: e.vault.name } as VaultMeta;
    return `<tr id="entry-${esc(hash)}"><td>${day(e.at)}</td>${includeVault ? `<td>${vaultLink(v)}<span class="meta">${esc(e.chain)}</span></td>` : ''}<td>${r ? `<a href="${resultPath(r)}">${esc(e.token.symbol)}</a>` : esc(e.token.symbol)}</td><td>${e.kind === 'outcome' ? `${state(e.state)}${e.state === 'took_effect' ? `<span class="meta">Lent ${e.cap ? amount(e.cap.allocation, r?.meta) : 'amount unavailable'}</span>` : ''}` : word(e)}</td><td>${r ? `<a href="${resultPath(r)}${e.kind === 'outcome' ? `#outcome-${encodeURIComponent(hash)}` : ''}"><code>${esc(hash.slice(0, 12))}</code></a>` : `<code>${esc(hash.slice(0, 12))}</code>`}</td></tr>`;
  }).join(''));
}
export function historyPage(s: Snapshot, filter: string | null) {
  const accepted = ['outside', 'within', 'no_call'].includes(filter ?? '') ? filter : null;
  const byHash = new Map(s.results.map(r => [r.hash, r]));
  const entries = s.entries.filter(({ entry: e }) => !accepted || (e.kind === 'outcome' ? byHash.get(e.of)?.verdict : e.verdict) === accepted).slice().reverse();
  return page('History', 'History', `${s.entries.length} entries · ${esc(freshness(s))}`,
    `<nav class="filters" aria-label="Filter by result">${[[null, 'All results'], ['outside', 'Outside'], ['within', 'Within'], ['no_call', 'No call']].map(([value, label]) => `<a href="/history${value ? `?result=${value}` : ''}" ${value === accepted ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>${entries.length ? historyTable(s, entries) : empty('No entries for this result.')}${resultNote}<section class="block" style="margin-top:38px"><h2>Verify the record</h2><p class="meta">Current head hash</p><p class="hash">${esc(s.head || 'No entries yet')}</p><p><a href="/history.jsonl">Download history.jsonl</a></p><pre>node src/verify.ts history.jsonl</pre><p>The head hash of 3 Nov 2026, 17:38 UTC is anchored in Bitcoin block 974419, mined 3 Nov 2026, 17:54 UTC: <a href="/proofs/record-head-bd4507cb.ots">download the OpenTimestamps file</a>.</p><p class="meta">Bitcoin confirmation must be checked with OpenTimestamps; this page does not check it. <a href="/docs#verify">Verification commands</a></p></section>`);
}
export function searchPage(s: Snapshot, query: string, matches = search(s, query)) {
  return page('Find a vault', 'Find a vault', query ? `${matches.length} matches for “${esc(query)}”` : 'Search the tracked vaults, or enter a full address for a live check.',
    `<form class="search search-page" action="/search" role="search"><label for="q">Vault name or address</label><div class="search-field"><input id="q" name="q" value="${esc(query)}" autocomplete="off" spellcheck="false"><button class="btn primary">Search</button></div></form>${matches.length ? table('Matching vaults', ['Vault', 'Network', 'Curator', 'Asset'], matches.map(v => `<tr><td>${vaultLink(v)}<span class="meta mono">${esc(short(v.address))}</span></td><td>${esc(v.network)}</td><td>${esc(v.curator || 'Not named')}</td><td>${esc(v.asset)}</td></tr>`).join('')) : query ? empty('No matching tracked vault. Try a name or a full 0x address.') : ''}`);
}
export function docsPage() {
  const example: LiveCheck = { at: '2026-11-03T17:38:50.651Z', vault: { name: 'К3 cbMaxxxing USDC', address: '0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C', chainId: 8453, chain: 'Base', curator: 'K3 Capital', asset: { symbol: 'USDC', decimals: 6 }, text: 'The vault aims to maximize depositors returns by lending USDC to markets collateralized by CB-issued wrappers. Allocations follow borrow demand with supply caps limiting exposure to any single market.' }, textHash: '21298ed2cd09ced95eec222d94e1312d7cb0ee2402ec7703accbc08e4ba5ceec', pinnedAt: '2026-11-02T23:18:53.000Z', model: 'gpt-5.4-mini', ruleVersion: 1,
    steps: [{ label: 'Pulled out the terms', by: 'SERV', detail: '1 term from stored terms, no model call' }], lent: [], results: [{ verdict: 'outside', clause: 'CB-issued wrappers', reason: 'token does not match any quoted term', statement: `AERO is outside the stated text: "CB-issued wrappers". ${permission}`, token: { symbol: 'AERO', address: '0x3f5bF3EdAc59d650D8fDf9657a71F2f904A3a4Ee' }, tx: '0x7177365f7ff75f8d7a57aca26ec6cdc537df75c29158fd9e180d1067407734c9', caps: { IncreaseAbsoluteCap: '5000000000000', IncreaseRelativeCap: '1000000000000000000' }, validFrom: '2026-11-05T13:38:57.000Z', state: 'waiting' }], modelCalls: 0 };
  return page('Docs', 'What Proviso checks', 'One rule, a dated result, and what happened after the wait.', `<div class="doc-layout"><nav class="doc-nav" aria-label="On this page"><a href="#rule">The rule</a><a href="#results">Three results</a><a href="#limits">Limits</a><a href="#api">API</a><a href="#agents">Agents and the terminal</a><a href="#verify">Verify</a></nav><div class="prose"><h2 id="rule">The rule</h2><p>For each queued collateral cap increase, compare the token with the categorical terms in the vault’s published text. SERV extracts named issuers, token lists and asset classes; code accepts only exact quotes and makes the comparison using token facts keyed by chain and address.</p><p>Proviso tracks Morpho Vault V2s with at least $500k and published text. The watcher reads every 15 minutes, records each result once, and follows recorded changes after their wait ends. Live checks can read smaller vaults and add no verdict to the record.</p><h2 id="results">Three results</h2><dl><dt class="r-out">Outside</dt><dd>The token is outside the stated text: every quoted term says outside.</dd><dt class="r-in">Within</dt><dd>The token fits at least one quoted term.</dd><dt class="r-none">No call</dt><dd>No categorical term, an unidentified token, or a term the code cannot test. Soft words such as “blue chip” are not categorical terms, and a term joined to them by “and” or “or”, as in “blue chip crypto and RWA”, never gives Outside. Nor does a term the text gives as an example, after “including” or “such as”.</dd></dl><p>${permission}</p><p>The vault page and the paid check also compare each collateral the vault lends against now, the same way. That comparison changes with every read and is not added to the record.</p><h2 id="limits">Limits</h2><ul><li>Only Morpho Vault V2 collateral cap increases are read. Timelock, gate, adapter and penalty changes are ignored.</li><li>A change first seen after its wait ends gets no recorded verdict, even if still queued. Changes recorded before the deadline keep being followed.</li><li>Asset-class terms are compared with the token’s CoinGecko categories, which the watcher buys through Kite Passport for vaults it tracks. A class the facts file doesn’t map, a token CoinGecko doesn’t list, or a wrapped, bridged or staked token with no matching category gives No call. Categories alone never put a token outside a real-world-asset term, since CoinGecko files some, such as reUSD, as stablecoins. “Staked ETH” is not mapped: CoinGecko’s staking categories don’t say which asset is staked.</li><li>The facts file is small: Coinbase wrappers on Base, cbBTC and cbETH on Ethereum, two tokens named AERO, and VVV. Other tokens give No call. A changed facts hash can produce a new verdict for a queued change.</li><li>K3’s queued AERO is <span class="address">0x3f5bF3EdAc59d650D8fDf9657a71F2f904A3a4Ee</span>, which CoinGecko lists as Aero (id <code>aero</code>), not Aerodrome Finance’s AERO at <span class="address">0x940181a94A35A4569E4529A3CDfB74e38FD98631</span>. The result says only that it is not a Coinbase wrapper.</li><li>Matching uses the token address. A familiar symbol at a different address gives No call.</li><li>Model extractions can vary. Stored terms are reused; a new rule version extracts again.</li><li>Texts are pinned from the first read. There is no earlier history; changing a text does not rewrite old results.</li><li>The record is a local, unsigned hash-linked file. Its holder can rewrite it. An independently retained head hash detects later changes to the covered entries; the timestamp below covers the named snapshot only.</li><li>A failed SERV request or a non-JSON reply records nothing. The watcher tries again on its next run.</li><li>A result compares words with a token list. It says nothing about intent, risk or loss. Proviso moves no money and gives no advice.</li></ul><h2 id="api">API</h2><p><code>POST /api/check</code>, also at <code>/v1/check</code>, runs one live check for $0.02 over x402: USDC on Base, USDC.e on the Kite chain, or pieUSD on Kite testnet. The payment settles only once the check is ready, so a failed check costs nothing.</p><pre>POST /api/check
{ "chainId": 8453, "vault": "0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C" }</pre><p>Response shape from a live check, with the steps and results arrays shortened here:</p><pre>${esc(JSON.stringify(example, null, 2))}</pre><p><code>GET /history.jsonl</code> downloads the record without payment.</p><h2 id="agents">Agents and the terminal</h2><p>The website, the MCP server and the command line all read the same record.</p><h3>MCP</h3><p>Proviso is an MCP server over Streamable HTTP at <code>/mcp</code>, free to use. Its tools are <code>queued_now</code>, <code>search_vaults</code>, <code>vault</code>, <code>check_result</code> and <code>live_check</code>. Live checks share the website’s limit of one run per vault per minute; <code>POST /api/check</code> is the paid route without that limit.</p><pre>claude mcp add --transport http proviso $PROVISO_URL/mcp</pre><h3>Command line</h3><p>One file in the repository, <code>bin/proviso.ts</code>. It needs Node 22.18 or later and nothing else.</p><pre>export PROVISO_URL=&lt;this server's address&gt;
node bin/proviso.ts queued
node bin/proviso.ts check 0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C
node bin/proviso.ts result &lt;hash&gt;
node bin/proviso.ts verify</pre><h2 id="verify">Verify the record</h2><p>Download <a href="/history.jsonl">history.jsonl</a>, then run the verifier from the project folder:</p><pre>node src/verify.ts history.jsonl</pre><p>It recomputes every entry’s hash and checks the link to the previous entry. Compare the resulting head with a copy kept independently.</p><p>The head hash at 3 Nov 2026, 17:38 UTC is anchored in Bitcoin block 974419, mined 3 Nov 2026, 17:54 UTC. Download the <a href="/proofs/record-head-bd4507cb.ots">OpenTimestamps file</a> and the <a href="/proofs/record-2026-11-03.jsonl">record at that time</a>, and verify the timestamp locally; this page does not check Bitcoin.</p><pre>node src/verify.ts record-2026-11-03.jsonl
ots verify -d bd4507cb23920f77b24f986f43f444071d10a14e40bbb7bb9cf1b9b72693fcf8 record-head-bd4507cb.ots</pre></div></div>`);
}
