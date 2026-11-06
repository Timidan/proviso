#!/usr/bin/env node
// Proviso from the terminal. Self-contained: Node 22.18 or later, no install. Talks to a Proviso server's MCP endpoint.
//   PROVISO_URL=http://localhost:8080 node bin/proviso.ts queued
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const BASE = (process.env.PROVISO_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const json = args.includes('--json') && !!args.splice(args.indexOf('--json'), 1);
const chain = flag('chain');
const [command, target] = args;

const USAGE = `proviso: check what a Morpho vault has queued against what it says it lends against.

  proviso queued                      everything queued now, soonest first
  proviso search <name or address>    find a tracked vault (look-alike letters folded)
  proviso vault <address> [--chain base|ethereum|katana]
  proviso result <hash>               one recorded result and what happened after the wait
  proviso check <address> [--chain]   check a vault live, step by step (free, one run per vault per minute)
  proviso pay <address> [--chain]     show the x402 terms for the paid check ($0.02, Base or Kite chain)
  proviso verify [file or url]        check every hash and link in the history

  --json prints the raw response. Server: ${BASE} (set PROVISO_URL to change).`;

async function tool(name: string, input: object = {}) {
  const r = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) });
  const body = await r.json() as any;
  if (body.error) throw new Error(body.error.message);
  if (body.result.isError) throw new Error(body.result.content?.[0]?.text ?? 'Request failed');
  return body.result.structuredContent;
}

const day = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const line = (r: any) => `${r.result.padEnd(38)} ${r.collateral.symbol.padEnd(8)} ${r.vault} (${r.network})  can take effect ${day(r.canTakeEffect)}  [${r.state.replace(/_/g, ' ')}]`;

async function findChain(address: string) {
  if (chain) return chain;
  const found = (await tool('search_vaults', { query: address })).vaults;
  return found[0]?.network ?? 'base';
}

async function main() {
  if (!command || command === 'help' || command === '--help') return console.log(USAGE);
  if (command === 'verify') {
    const source = target ?? `${BASE}/history.jsonl`;
    const text = /^https?:/.test(source) ? await (await fetch(source)).text() : readFileSync(source, 'utf8');
    let prev = '';
    const lines = text.trim().split('\n').map(l => JSON.parse(l));
    lines.forEach(({ hash, entry }, i) => {
      if (createHash('sha256').update(JSON.stringify(entry)).digest('hex') !== hash) throw new Error(`line ${i + 1}: hash does not match its entry`);
      if (entry.prev !== prev) throw new Error(`line ${i + 1}: does not point at the line before it`);
      prev = hash;
    });
    return console.log(`${lines.length} entries verify. Head ${prev}`);
  }
  if (command === 'pay') {
    if (!target) throw new Error('Give a vault address.');
    const r = await fetch(`${BASE}/api/check`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chainId: { base: 8453, ethereum: 1, katana: 747474 }[await findChain(target)] ?? 8453, vault: target }) });
    const body = await r.json() as any;
    if (json) return console.log(JSON.stringify(body, null, 2));
    if (r.status !== 402) return console.log(`${r.status}: ${body.error ?? JSON.stringify(body)}`);
    const terms = body.accepts.map((a: any) => `  ${a.extra.name} on ${a.network}: ${a.amount} base units to ${a.payTo}`).join('\n');
    return console.log(`Payment required, $0.02, x402 v${body.x402Version}. Pay any one of:\n${terms}\nPay with an x402 client such as a Kite Passport session, then resend with the PAYMENT-SIGNATURE header.`);
  }
  const data = command === 'queued' ? await tool('queued_now')
    : command === 'search' ? await tool('search_vaults', { query: target ?? '' })
    : command === 'vault' ? await tool('vault', { chain: await findChain(target ?? ''), address: target })
    : command === 'result' ? await tool('check_result', { hash: target })
    : command === 'check' ? await tool('live_check', { chain: await findChain(target ?? ''), address: target })
    : (() => { throw new Error(`Unknown command: ${command}\n\n${USAGE}`); })();
  if (json) return console.log(JSON.stringify(data, null, 2));
  if (command === 'queued') {
    console.log(`${data.queued.length} queued · ${data.vaultsRead} vaults read ${data.lastRead ? day(data.lastRead) : 'not yet'}\n`);
    for (const r of data.queued) console.log(line(r));
    return console.log(`\n${data.note}`);
  }
  if (command === 'search') return data.vaults.forEach((v: any) => console.log(`${v.name}  ${v.network}  ${v.address}  curator ${v.curator}`));
  if (command === 'vault') {
    if (!data.tracked) return console.log(data.note);
    console.log(`${data.vault.name} · ${data.vault.network} · curator ${data.vault.curator}\n\n“${data.statedText}”\n`);
    console.log(`Terms: ${(data.terms ?? []).map((t: any) => `“${t.quote}” (${t.kind})`).join('; ') || 'none'}\n`);
    for (const r of data.queued) console.log(line(r));
    return console.log(`\n${data.note}`);
  }
  if (command === 'result') return console.log(`${line(data)}\nclause: ${data.clause ?? '—'}\ntx: ${data.tx}\nhash ${data.hash}\nprevious ${data.previousHash}\n${data.note}`);
  if (command === 'check') {
    if (!data.vault) return console.log(data.steps[0]?.detail ?? 'No vault at this address.');
    console.log(`${data.vault.name} · ${data.vault.chain} · checked ${day(data.at)}\n`);
    data.steps.forEach((s: any, i: number) => console.log(`${String(i + 1).padStart(2)}. ${s.label.padEnd(40)} ${s.by.padEnd(5)} ${s.detail}`));
    console.log('');
    for (const r of data.results) console.log(`${(r.verdict === 'outside' ? 'Outside: outside the stated text' : r.verdict === 'within' ? 'Within' : 'No call').padEnd(34)} ${r.token.symbol.padEnd(8)} can take effect ${day(r.validFrom)}`);
    return console.log(`\n${data.note}`);
  }
}

main().catch(e => { console.error(`proviso: ${(e as Error).message}`); process.exit(1); });
