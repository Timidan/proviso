#!/usr/bin/env node
// A yield agent's check before it deposits: pay Proviso $0.02 through Kite Passport, read the result, answer hold or go ahead.
// It never deposits. Needs `kpass` logged in, with an allowance or an approved session, and Proviso at a public https address.
//   PROVISO_URL=https://proviso.example node agent/deposit-check.ts 0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C [--chain 8453]
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const args = process.argv.slice(2);
const at = args.indexOf('--chain');
const chainId = at >= 0 ? Number(args.splice(at, 2)[1]) : 8453;
const [vault] = args;
const base = (process.env.PROVISO_URL ?? '').replace(/\/$/, '');
if (!/^0x[0-9a-fA-F]{40}$/.test(vault ?? '') || !base.startsWith('https://')) {
  console.error('Usage: PROVISO_URL=https://… node agent/deposit-check.ts <vault address> [--chain 8453|1|747474]');
  process.exit(2);
}

// execFile, not a shell, so the URL and body are never interpreted.
let out: any;
try {
  out = JSON.parse(execFileSync('kpass', ['session', 'execute', '--url', `${base}/api/check`, '--method', 'POST', '--idempotency-key', randomUUID(),
    '--headers', JSON.stringify({ 'content-type': 'application/json' }), '--body', JSON.stringify({ chainId, vault }), '--output', 'json'],
    { encoding: 'utf8', timeout: 300_000 }));
} catch (e: any) {
  const body = e.stdout ? JSON.parse(e.stdout) : null;
  console.error(`Payment or check failed: ${body?.error ?? e.message}${body?.error_code ? ` (${body.error_code})` : ''}`);
  process.exit(1);
}

const check = out.x402?.parsed_response_body ?? out.payment?.parsed_response_body;
if (!check?.results) { console.error(`Proviso answered ${out.x402?.status_code ?? '?'} without a check.`); process.exit(1); }
const open = check.results.filter((r: any) => r.state === 'waiting' || r.state === 'can_take_effect');
const outside = open.filter((r: any) => r.verdict === 'outside');
const paid = out.payment?.payment_response?.reference ?? out.payment_receipt?.transaction_hash ?? 'see kpass activity';

console.log(`${check.vault?.name ?? vault} · checked ${check.at} · paid $0.02, tx ${paid}`);
for (const r of open) console.log(`  ${r.verdict === 'outside' ? 'Outside the stated text' : r.verdict === 'within' ? 'Within' : 'No call'}: ${r.token.symbol}${r.clause ? ` (“${r.clause}”)` : ''}, can take effect ${r.validFrom}`);
if (outside.length) {
  console.log(`HOLD: ${outside.length} queued ${outside.length === 1 ? 'change is' : 'changes are'} outside the vault's stated text. A queued cap is permission to lend, not an allocation.`);
  process.exit(10);
}
console.log(open.length ? 'GO AHEAD: nothing queued is outside the stated text.' : 'GO AHEAD: nothing is queued.');
