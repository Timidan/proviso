import type { IncomingMessage, ServerResponse } from 'node:http';
import { checkVault } from './check.ts';

// POST /api/check (or /v1/check, the path Kite's catalog requires) {chainId, vault}: a live check of one vault, paid over x402 v2 through a facilitator.
// The payment is verified first and settled only once the check is ready, so a failed check costs nothing.
const PAY_TO = process.env.X402_PAY_TO ?? '';
const FACILITATOR = process.env.X402_FACILITATOR ?? 'https://facilitator.pieverse.io/v2';
// $0.02 each: USDC on Base, USDC.e on the Kite chain (both 6 decimals), and pieUSD on Kite testnet (18 decimals, test money),
// which Kite's service catalog asks for before it lists a service.
const accept = (network: string, asset: string, amount: string, name: string, version: string) =>
  ({ scheme: 'exact', network, amount, asset, payTo: PAY_TO, maxTimeoutSeconds: 120, extra: { name, version } });
const ACCEPTS = [
  accept('eip155:8453', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', '20000', 'USD Coin', '2'),
  accept('eip155:2366', '0x7aB6f3ed87C42eF0aDb67Ed95090f8bF5240149e', '20000', 'Bridged USDC (Kite AI)', '2'),
  accept('eip155:2368', '0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A', '20000000000000000', 'pieUSD', '1'),
];
const CHAINS = new Set([1, 8453, 747474]);

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64');
const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) =>
  res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));

async function facilitator(step: 'verify' | 'settle', body: object): Promise<any> {
  const r = await fetch(`${FACILITATOR}/${step}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  return r.json();
}

async function readBody(req: IncomingMessage) {
  let s = '';
  for await (const chunk of req) { s += chunk; if (s.length > 10_000) throw new Error('body too large'); }
  return s;
}

export async function apiCheck(req: IncomingMessage, res: ServerResponse) {
  if (!PAY_TO) return send(res, 503, { error: 'Payments are not set up on this server yet.' });
  let input: any;
  try { input = JSON.parse((await readBody(req)) || '{}'); } catch { return send(res, 400, { error: 'Send JSON: {"chainId": 8453, "vault": "0x…"}' }); }
  const chainId = Number(input.chainId), vault = String(input.vault ?? '');
  if (!CHAINS.has(chainId) || !/^0x[0-9a-fA-F]{40}$/.test(vault)) return send(res, 400, { error: 'chainId must be 1, 8453 or 747474, and vault a 0x address.' });

  const resource = { url: `${req.headers['x-forwarded-proto'] ?? 'http'}://${req.headers.host}${new URL(req.url ?? '/', 'http://x').pathname}`, mimeType: 'application/json',
    description: 'Proviso: one Morpho vault checked live, its queued collateral against its own stated text' };
  // One line per request in the container log, so paid traffic can be watched with `docker logs -f`.
  const log = (status: number, note: string) => console.log(`api/check | ${status} | ${chainId}:${vault} | ${note}`);
  const required = (error: string) => { log(402, error); const pr = { x402Version: 2, error, resource, accepts: ACCEPTS }; send(res, 402, pr, { 'PAYMENT-REQUIRED': b64(pr) }); };

  const header = req.headers['payment-signature'] ?? req.headers['x-payment'];
  if (!header) return required('Payment required: $0.02 in USDC on Base or USDC.e on the Kite chain.');
  let payload: any;
  try { payload = JSON.parse(Buffer.from(String(header), 'base64').toString()); } catch { return required('The payment header is not base64 JSON.'); }
  const body = { x402Version: 2, paymentPayload: payload, paymentRequirements: ACCEPTS.find(a => a.network === payload?.accepted?.network) ?? ACCEPTS[0] };

  const verified = await facilitator('verify', body).catch(e => ({ isValid: false, invalidReason: `facilitator unreachable (${e.message})` }));
  if (!verified.isValid) return required(`Payment not valid: ${verified.invalidReason ?? 'no reason given'}.`);
  let result;
  try { result = await checkVault(vault, chainId); } catch (e) { log(502, (e as Error).message); return send(res, 502, { error: `The check failed, so no payment was taken: ${(e as Error).message}` }); }
  if (!result.vault) { log(404, 'no vault, no payment taken'); return send(res, 404, { error: 'No Morpho Vault V2 at this address on this chain. No payment was taken.' }); }
  const settled = await facilitator('settle', body).catch(e => ({ success: false, errorReason: `facilitator unreachable (${e.message})` }));
  if (!settled.success) return required(`Payment did not settle: ${settled.errorReason ?? 'no reason given'}.`);
  log(200, `paid by ${settled.payer ?? payload?.payload?.authorization?.from ?? 'unknown'}, tx ${settled.transaction ?? 'unknown'}`);
  send(res, 200, result, { 'PAYMENT-RESPONSE': b64(settled) });
}
