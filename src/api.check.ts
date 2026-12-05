import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// The agent routes, with nothing reached over the network: the facilitator is stubbed and the live checks are stand-ins.
process.env.X402_PAY_TO = '0x0000000000000000000000000000000000000001';
const real = globalThis.fetch;
let verifies = 0;
globalThis.fetch = (async (url: any, init?: any) => {
  if (String(url).includes('facilitator')) { verifies++; await new Promise(r => setTimeout(r, 300)); return new Response(JSON.stringify({ isValid: false, invalidReason: 'stub' })); }
  return real(url, init);
}) as any;
const { apiCheck } = await import('./api.ts');
const { mcp } = await import('./mcp.ts');
const K3 = { chain: 'base', address: '0x0548A36028FFdc7D5aaA7A182f0d1FE0264F5A5C' };

// One payment sent twice at once, the second time with its JSON spaced differently: one check goes ahead, the other is refused with 409
// before any work.
const payment = { accepted: { network: 'eip155:8453' }, payload: { signature: '0xabc', authorization: { from: '0xAbC0000000000000000000000000000000000001', nonce: '0x01' } } };
const paidCall = (header = Buffer.from(JSON.stringify(payment)).toString('base64')) => new Promise<number>(resolve => {
  const req: any = { headers: { 'payment-signature': header, host: 'x' }, url: '/api/check', method: 'POST', async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(K3)); } };
  apiCheck(req, { writeHead(code: number) { resolve(code); return this; }, end() {}, setHeader() {} } as any);
});
assert.deepEqual((await Promise.all([paidCall(), paidCall(Buffer.from(JSON.stringify(payment, null, 2)).toString('base64'))])).sort(), [402, 409]);
assert.equal(verifies, 1);

// The free period: deposit_check runs before FREE_UNTIL, asks for payment after it, unless the market key is sent.
process.env.MARKET_KEY = 'test-key';
const stub = (answer: string) => async () => ({ answer, message: answer, reasons: [], at: 'now', policy: null, terms: [], shares: null, sharesByRule: null, steps: [], model: 'stub', vault: { name: 'K3', chain: 'Base', address: K3.address } }) as any;
const tool = (name: string, args: object, url = '/mcp') => new Promise<any>(resolve => {
  const req: any = { method: 'POST', url, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })); } };
  mcp(req, { writeHead() { return this; }, end(body: string) { resolve(JSON.parse(body).result.structuredContent); } } as any, stub('free'), async () => [], stub('paid'));
});
process.env.PROVISO_NOW = '2026-11-24T23:59:59Z';
const before = await tool('deposit_check', K3);
assert.equal(before.answer, 'free');
assert.equal(before.freeUntil, '2026-11-25T00:00:00Z');
process.env.PROVISO_NOW = '2026-11-25T00:00:00Z';
const after = await tool('deposit_check', { ...K3, chain: 'arbitrum' });
assert.equal(after.answer, null);
assert.equal(after.paymentRequired, true);
assert.deepEqual(after.pay.body, { chain: 42161, address: K3.address });
assert.equal((await tool('live_check', K3)).paymentRequired, true);
// The record tools stay free. A fresh clone has no database until the watcher's first run, so there is nothing to search yet.
if (existsSync('data/proviso.db')) assert.ok(Array.isArray((await tool('search_vaults', { query: 'K3' })).vaults));
assert.equal((await tool('deposit_check', K3, '/mcp?key=test-key')).answer, 'paid');
assert.equal((await tool('deposit_check', K3, '/mcp?key=wrong')).paymentRequired, true);
console.log('api.check: one payment pays for one check (402 then 409, one verify); live tools ask for payment from FREE_UNTIL unless the market key is sent');
