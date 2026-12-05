import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { checkVault, policyArg } from './check.ts';
import { target } from './data.ts';
import { pay } from './kite.ts';

// POST /api/check (or its alias /v1/check) {chain, address, policy?}: a live check of one vault, paid over x402 v2 through a facilitator.
// The payment is verified first and settled only once the check is ready, so a failed check costs nothing.
const PAY_TO = process.env.X402_PAY_TO ?? '';
// One payment pays for one check. Nothing is settled until the check is ready, so the same payment header sent again while its
// check runs would verify again and start more model calls and Kite purchases on one payment. A payment is refused while its check
// runs, and for ten minutes after it verified, whether or not it then settled: a payment that verifies and never settles must not buy
// one check after another. It is known by who signed it and its nonce, not by the header's bytes, so the
// same authorization spaced or encoded differently is still the same payment.
// ponytail: kept in this process only. Run more than one server and the lock moves to the database.
const running = new Set<string>(), paid = new Map<string, number>();
// A wallet whose payments verify and then fail to settle gets two such tries an hour: each one cost a check and perhaps bought records.
const unsettled = new Map<string, number[]>();
const FACILITATOR = process.env.X402_FACILITATOR ?? 'https://facilitator.pieverse.io/v2';
// $0.02 each: USDC on Base or USDC.e on the Kite chain (both 6 decimals).
const accept = (network: string, asset: string, amount: string, name: string, version: string) =>
  ({ scheme: 'exact', network, amount, asset, payTo: PAY_TO, maxTimeoutSeconds: 120, extra: { name, version } });
export const ACCEPTS = [
  accept('eip155:8453', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', '20000', 'USD Coin', '2'),
  accept('eip155:2366', '0x7aB6f3ed87C42eF0aDb67Ed95090f8bF5240149e', '20000', 'Bridged USDC (Kite AI)', '2'),
];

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
  try { input = JSON.parse((await readBody(req)) || '{}'); } catch { return send(res, 400, { error: 'Send JSON: {"chain": "base", "address": "0x…"}' }); }
  let chainId: number, vault: string;
  try { ({ chainId, address: vault } = target(input)); } catch (e) { return send(res, 400, { error: (e as Error).message }); }
  let policy: string | null;
  try { policy = policyArg(input.policy); } catch (e) { return send(res, 400, { error: (e as Error).message }); }

  // The address a payer is told to pay for is the server's own, not one a request's headers can set.
  const origin = process.env.PUBLIC_URL?.replace(/\/$/, '') ?? `${req.headers['x-forwarded-proto'] ?? 'http'}://${req.headers.host}`;
  const resource = { url: `${origin}${new URL(req.url ?? '/', 'http://x').pathname}`, mimeType: 'application/json',
    description: 'Proviso: one Morpho vault checked live, its queued collateral against its own stated text' };
  // One line per request in the container log, so paid traffic can be watched with `docker logs -f`.
  const log = (status: number, note: string) => console.log(`api/check | ${status} | ${chainId}:${vault} | ${note}`);
  const required = (error: string) => { log(402, error); const pr = { x402Version: 2, error, resource, accepts: ACCEPTS }; send(res, 402, pr, { 'PAYMENT-REQUIRED': b64(pr) }); };

  const header = req.headers['payment-signature'] ?? req.headers['x-payment'];
  if (!header) return required('Payment required: $0.02 in USDC on Base or USDC.e on the Kite chain.');
  let payload: any;
  try { payload = JSON.parse(Buffer.from(String(header), 'base64').toString()); } catch { return required('The payment header is not base64 JSON.'); }
  const body = { x402Version: 2, paymentPayload: payload, paymentRequirements: ACCEPTS.find(a => a.network === payload?.accepted?.network) ?? ACCEPTS[0] };

  const auth = payload?.payload?.authorization;
  const id = createHash('sha256').update(auth?.from && auth?.nonce ? `${auth.from}|${auth.nonce}`.toLowerCase() : String(payload?.payload?.signature ?? header)).digest('hex');
  for (const [k, at] of paid) if (Date.now() - at > 600_000) paid.delete(k);
  if (running.has(id) || paid.has(id)) { log(409, 'payment already used'); return send(res, 409, { error: 'This payment is already paying for a check. One payment pays for one check: sign a new one.' }); }
  const payer = String(auth?.from ?? id).toLowerCase(), failures = (unsettled.get(payer) ?? []).filter(t => Date.now() - t < 3_600_000);
  if (failures.length >= 2) { log(429, 'two unsettled payments this hour'); return send(res, 429, { error: 'Two payments from this wallet verified and then did not settle in the last hour. Try again later.' }); }
  running.add(id);
  try {
  const verified = await facilitator('verify', body).catch(e => ({ isValid: false, invalidReason: `facilitator unreachable (${e.message})` }));
  if (!verified.isValid) return required(`Payment not valid: ${verified.invalidReason ?? 'no reason given'}.`);
  paid.set(id, Date.now());
  let result;
  // A paid check buys the CoinGecko records it is missing through Kite Passport, with a 30-second limit on each purchase.
  try { result = await checkVault(vault, chainId, { policy, pay: url => pay(url, 30_000) }); } catch (e) { log(502, (e as Error).message); return send(res, 502, { error: `The check failed, so no payment was taken: ${(e as Error).message}` }); }
  if (!result.vault) { log(404, 'no vault, no payment taken'); return send(res, 404, { error: 'No Morpho vault at this address on this chain. No payment was taken.' }); }
  // A record this check bought stays in the cache even if the payment below fails to settle: the purchase is already made, and the
  // next check of that token reads it instead of buying it again.
  const settled = await facilitator('settle', body).catch(e => ({ success: false, errorReason: `facilitator unreachable (${e.message})` }));
  if (!settled.success) { unsettled.set(payer, [...failures, Date.now()]); return required(`Payment did not settle: ${settled.errorReason ?? 'no reason given'}. Sign a new payment to try again.`); }
  log(200, `paid by ${settled.payer ?? payload?.payload?.authorization?.from ?? 'unknown'}, tx ${settled.transaction ?? 'unknown'}, records bought ${result.purchases.length}`);
  send(res, 200, result, { 'PAYMENT-RESPONSE': b64(settled) });
  } finally { running.delete(id); }
}
