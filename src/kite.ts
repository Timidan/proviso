import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Facts, Rule } from './rules.ts';

// A token's CoinGecko record, bought through Kite Passport once and kept in the `categories` table. The watcher buys records for
// the vaults it tracks; the paid check buys the ones it is missing. Both come here, so a token is never bought twice.

const run = promisify(execFile);
export type Payment = { amount?: string; network?: string; tx?: string };
export type Pay = (url: string) => Promise<{ body: any; payment: Payment }>;

// One paid GET through Kite Passport. execFile, not a shell, so the URL is never interpreted. Not the sync call: the server keeps
// answering other requests while a paid check waits for its purchase.
export async function pay(url: string, timeout = 120_000): ReturnType<Pay> {
  let out: any;
  try {
    out = JSON.parse((await run('kpass', ['session', 'execute', '--url', url, '--method', 'GET', '--idempotency-key', randomUUID(), '--output', 'json'],
      { encoding: 'utf8', timeout })).stdout);
  } catch (e: any) {
    // kpass prints its reason as JSON on stdout; the exception message only says the command failed.
    let why: any = {};
    try { why = JSON.parse(e.stdout); } catch { /* not JSON */ }
    throw new Error(`kpass: ${why.error_code ?? why.code ?? ''} ${why.error ?? String(e.message).split('\n')[0]}`.trim());
  }
  const body = out.x402?.parsed_response_body;
  if (!body) throw new Error(`${new URL(url).host} answered ${out.x402?.status_code ?? '?'}`);
  return { body, payment: { amount: out.payment?.amount, network: out.payment?.network, tx: out.payment?.transaction_hash } };
}

export const GECKO_NETWORK: Record<number, string> = { 1: 'eth', 10: 'optimism', 143: 'monad', 988: 'stable', 999: 'hyperevm', 4217: 'tempo', 4663: 'robinhood',
  5042: 'arc', 8453: 'base', 42161: 'arbitrum', 747474: 'katana' };

// The facts file places a token it knows by address, and for a class term only if it gives the token's class.
export const placed = (facts: Facts, rules: Rule[], chainId: number, address: string) => {
  const t = facts.tokens[`${chainId}:${address.toLowerCase()}`] as any;
  return !!t && (!rules.some(r => r.kind === 'asset_class') || !!t.class);
};

// bought: this call paid for the record (false when it was already kept, or CoinGecko doesn't list the token).
export type Categories = { coinId: string | null; list: string[]; at: string; payments: Payment[]; name?: string; symbol?: string; homepage?: string; bought: boolean };
const fromCoin = (coin: any) => ({ name: coin?.name, symbol: coin?.symbol, homepage: coin?.homepage });

// GeckoTerminal's free API gives the token's CoinGecko id; the record is bought from x402atlas through Kite Passport. Only runs where
// KPASS_HOME is set (the server). A failed lookup or purchase stores nothing: the token is judged without a record and tried again later.
export async function categoriesFor(db: DatabaseSync, chainId: number, address: string, { buy = true, pay: paid = pay as Pay } = {}): Promise<Categories | null> {
  const token = `${chainId}:${address.toLowerCase()}`;
  const row = db.prepare('SELECT coin_id, categories, at, payments, coin FROM categories WHERE token=?').get(token) as Record<string, string> | undefined;
  if (row) return { coinId: row.coin_id, list: JSON.parse(row.categories), at: row.at, payments: JSON.parse(row.payments), ...fromCoin(JSON.parse(row.coin ?? 'null')), bought: false };
  if (!buy || !process.env.KPASS_HOME || !GECKO_NETWORK[chainId]) return null;
  try {
    // A 404 means GeckoTerminal doesn't know the token, so it isn't listed; any other failure is retried next run.
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${GECKO_NETWORK[chainId]}/tokens/${address}`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok && r.status !== 404) throw new Error(`GeckoTerminal ${r.status}`);
    const coinId: string | null = r.ok ? (await r.json() as any).data?.attributes?.coingecko_coin_id ?? null : null;
    const coin = coinId ? await paid(`https://coingecko.use.x402atlas.com/coin?id=${encodeURIComponent(coinId)}`) : null;
    const c: Categories = { coinId, list: coin?.body.categories ?? [], at: new Date().toISOString(), payments: coin ? [coin.payment] : [], ...fromCoin(coin?.body), bought: !!coin };
    // OR IGNORE: a paid check and the watcher may buy the same token at once (separate processes). The first record is kept; the
    // second purchase is paid for all the same, which this does not prevent.
    db.prepare('INSERT OR IGNORE INTO categories(token, coin_id, categories, at, payments, coin) VALUES(?,?,?,?,?,?)')
      .run(token, c.coinId, JSON.stringify(c.list), c.at, JSON.stringify(c.payments), coin ? JSON.stringify(coin.body) : null);
    console.log(`categories | ${token} | ${coinId ?? 'not on CoinGecko, nothing bought'} | ${c.list.join(', ')} | paid ${JSON.stringify(c.payments)}`);
    return c;
  } catch (e) {
    console.log(`categories not bought | ${token} | ${(e as Error).message.split('\n')[0]}`);
    return null;
  }
}
