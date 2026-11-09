import { DatabaseSync } from 'node:sqlite';
import { changeKey } from './data.ts';

// Telegram alerts: a new outside result, and later whether that change took effect or was withdrawn. Off without TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.
const env = () => ({ token: process.env.TELEGRAM_BOT_TOKEN, chat: process.env.TELEGRAM_CHAT_ID, url: (process.env.PUBLIC_URL ?? 'https://proviso.timidan.xyz').replace(/\/$/, '') });

export async function send(text: string): Promise<void> {
  const { token, chat } = env();
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(20_000) });
  const body = await r.json().catch(() => ({})) as { ok?: boolean; description?: string };
  if (!r.ok || !body.ok) throw new Error(`Telegram ${r.status} ${body.description ?? ''}`.trim());
}

const utc = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(iso)).replace(',', '') + ' UTC';
const from = (iso: string) => {
  const m = Math.ceil((Date.parse(iso) - Date.now()) / 60_000);
  return m <= 0 ? 'now' : m >= 1440 ? `in ${Math.floor(m / 1440)} d ${Math.floor(m % 1440 / 60)} h` : `in ${Math.floor(m / 60)} h ${m % 60} m`;
};
const amount = (raw: string, v?: { asset: string; decimals: number }) =>
  raw === '340282366920938463463374607431768211455' ? 'No limit' : !v ? `${raw} base units` : `${(Number(raw) / 10 ** v.decimals).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${v.asset}`;

type Entry = any;
export function text(db: DatabaseSync, hash: string, e: Entry, v: Entry): string {
  const { url } = env();
  const meta = db.prepare('SELECT asset, decimals FROM vaults WHERE chain=? AND address=?').get(v.chainId, v.vault.address.toLowerCase()) as { asset: string; decimals: number } | undefined;
  const link = `${url}/checks/${e.kind === 'outcome' ? e.of : hash}`;
  if (e.kind === 'outcome')
    return `${v.token.symbol} on ${v.vault.name} (${v.chain}): the queued cap ${e.state === 'took_effect' ? 'took effect' : 'was withdrawn before it took effect'}, seen ${utc(e.at)}.\n`
      + `It was recorded as outside the stated text: "${v.clause}"\n${link}`;
  const cap = v.caps.IncreaseAbsoluteCap !== undefined ? amount(v.caps.IncreaseAbsoluteCap, meta)
    : v.caps.IncreaseRelativeCap !== undefined ? `${(Number(v.caps.IncreaseRelativeCap) / 1e16).toLocaleString('en-US')}% of vault` : 'Not available';
  return `${v.token.symbol} is outside the stated text of ${v.vault.name} (${v.chain}).\n"${v.clause}"\n`
    + `Queued cap: ${cap}\nCurator: ${v.curator || 'Not named'}\nCan take effect: ${utc(v.validFrom)}, ${from(v.validFrom)}\n`
    + `A queued cap is permission to lend, not an allocation.\n${link}`;
}

// Called at the end of each watcher run. `since` is when the run started: on the first run with alerts on, everything recorded
// before it counts as already sent, so the channel starts with new events only.
// ponytail: an alert Telegram keeps refusing blocks the ones after it each run; fine for a channel this size.
export async function alerts(db: DatabaseSync, since: string): Promise<void> {
  const { token, chat } = env();
  if (!token || !chat) return;
  db.exec('CREATE TABLE IF NOT EXISTS alerts(key TEXT PRIMARY KEY, at TEXT)');
  const rows = (db.prepare('SELECT hash, entry FROM verdicts ORDER BY rowid').all() as { hash: string; entry: string }[]).map(r => ({ hash: r.hash, e: JSON.parse(r.entry) }));
  const byHash = new Map(rows.map(r => [r.hash, r.e]));
  const due: { key: string; hash: string; e: Entry; v: Entry }[] = [];
  for (const { hash, e } of rows) {
    const v = e.kind === 'outcome' ? byHash.get(e.of) : e;
    if (v?.verdict !== 'outside' || (e.kind === 'outcome' && e.state !== 'took_effect' && e.state !== 'withdrawn')) continue;
    due.push({ key: `${e.kind === 'outcome' ? e.state : 'outside'}|${changeKey(e)}`, hash, e, v });
  }
  const sent = new Set((db.prepare('SELECT key FROM alerts').all() as { key: string }[]).map(r => r.key));
  const mark = (key: string) => { db.prepare('INSERT OR IGNORE INTO alerts VALUES(?,?)').run(key, new Date().toISOString()); sent.add(key); };
  if (!sent.has('seeded')) {
    for (const d of due) if (d.e.at < since) mark(d.key);
    mark('seeded');
  }
  for (const d of due) {
    if (sent.has(d.key)) continue;
    try { await send(text(db, d.hash, d.e, d.v)); mark(d.key); }
    catch (e) { console.log(`telegram alert not sent | ${d.v.vault.name} | ${d.v.token.symbol} | ${(e as Error).message.split('\n')[0]}`); return; }
  }
}

// node --env-file=.env src/telegram.ts "text" sends one test message.
if (process.argv[1]?.endsWith('telegram.ts') && process.argv[2]) {
  const { token, chat } = env();
  if (!token || !chat) { console.log('Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.'); process.exit(1); }
  await send(process.argv[2]).then(() => console.log('sent'), e => { console.log(`not sent: ${e.message}`); process.exit(1); });
}
