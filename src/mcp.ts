import type { IncomingMessage, ServerResponse } from 'node:http';
import { load, search, vkey, lentNow, type Result, type Holding } from './data.ts';
import type { LiveCheck } from './check.ts';
import { decide } from './decide.ts';

// Proviso as an MCP server over Streamable HTTP at /mcp: JSON-RPC requests in, JSON responses out, no session.
// Free and read-only. Live checks share the website's limits; the paid, unlimited route is POST /api/check.

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const NETWORKS: Record<string, number> = { base: 8453, ethereum: 1, katana: 747474 };
const PERMISSION = 'A queued cap is permission to lend, not an allocation.';
const WORDS: Record<string, string> = { outside: 'Outside: outside the stated text', within: 'Within the stated text', no_call: 'No call' };
const chainOf = (v: unknown) => typeof v === 'number' ? v : NETWORKS[String(v ?? '').toLowerCase()] ?? Number(v);

const address = { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$', description: 'Vault address' };
const chain = { type: ['string', 'integer'], description: 'base, ethereum or katana, or chain id 8453, 1 or 747474' };
const TOOLS = [
  { name: 'queued_now', description: 'Every queued collateral cap increase Proviso is following, soonest first, with its result against the vault\'s stated text and what has happened since.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'search_vaults', description: 'Find Morpho Vault V2s Proviso tracks by name or address. Look-alike letters are folded, so "K3" finds "К3".',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'vault', description: 'One tracked vault: its stated text, the terms SERV pulled out of it, its queued changes with results, its caps and amount lent, and its history.',
    inputSchema: { type: 'object', properties: { chain, address }, required: ['chain', 'address'] } },
  { name: 'wallet', description: 'The Morpho Vault V2s a wallet holds, with the amount held, the terms each vault\'s text states, any queued change still waiting, and any collateral lent outside the stated text. Read from Morpho, not stored.',
    inputSchema: { type: 'object', properties: { address: { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$', description: 'Wallet address' } }, required: ['address'] } },
  { name: 'check_result', description: 'One recorded result by its hash: the clause, the token, the transaction, how it was decided, and what happened after the wait.',
    inputSchema: { type: 'object', properties: { hash: { type: 'string', pattern: '^[0-9a-f]{64}$' } }, required: ['hash'] } },
  { name: 'deposit_check', description: 'Before depositing into a Morpho Vault V2, check it now and get one answer: HOLD if anything its curator has queued, or anything it lends against now, is outside the vault\'s stated text; NO CALL if Proviso can\'t place a token against the text; otherwise GO AHEAD. Same limit as live_check.',
    inputSchema: { type: 'object', properties: { chain, address }, required: ['chain', 'address'] } },
  { name: 'live_check', description: 'Check one vault now against its stated text, step by step. Nothing is recorded. Limited to one run per vault per minute; the paid route POST /api/check has no limit.',
    inputSchema: { type: 'object', properties: { chain, address }, required: ['chain', 'address'] } },
];

const brief = (r: Result) => ({ hash: r.hash, vault: r.vault.name, address: r.vault.address, network: r.chain, curator: r.curator,
  collateral: r.token, result: WORDS[r.verdict] ?? r.verdict, clause: r.clause || null, reason: r.reason, queuedCap: r.caps,
  canTakeEffect: r.validFrom, state: r.state, recorded: r.at });

type Wallet = (address: string) => Promise<Holding[]>;
async function call(name: string, args: any, liveCheck: (address: string, chainId: number) => Promise<LiveCheck>, wallet: Wallet) {
  if (name === 'deposit_check') {
    const chainId = chainOf(args.chain), result = await liveCheck(String(args.address), chainId);
    if (!result.vault) return { answer: null, message: `No Morpho Vault V2 at ${args.address} on that chain.` };
    const d = decide(result), net = Object.keys(NETWORKS).find(k => NETWORKS[k] === chainId);
    return { answer: d.answer, message: d.message, reasons: d.lines, vault: result.vault.name, checkedAt: result.at,
      page: `${(process.env.PUBLIC_URL ?? 'https://proviso.timidan.xyz').replace(/\/$/, '')}/vaults/${net}/${result.vault.address}`, note: PERMISSION };
  }
  if (name === 'live_check') {
    const result = await liveCheck(String(args.address), chainOf(args.chain));
    return { ...result, note: `${PERMISSION} Live checks are not recorded.` };
  }
  if (name === 'wallet') {
    if (!/^0x[0-9a-fA-F]{40}$/.test(String(args.address))) throw new Error('address must be a full 0x wallet address.');
    return { vaults: (await wallet(String(args.address))).map(h => ({ vault: h.vault, held: { assets: h.assets, usd: h.usd }, tracked: h.tracked, terms: h.rules,
      waiting: h.waiting.map(brief), lentOutside: h.outside.map(c => ({ collateral: c.token, lent: c.allocation, clause: c.clause })) })), note: PERMISSION };
  }
  const snap = load();
  if (name === 'queued_now') {
    const open = snap.results.filter(r => !r.superseded && (r.state === 'waiting' || r.state === 'can_take_effect')).sort((a, b) => a.validFrom.localeCompare(b.validFrom));
    return { lastRead: snap.run?.at ?? null, vaultsRead: snap.run?.vaults ?? 0, queued: open.map(brief), historyHead: snap.head, note: PERMISSION };
  }
  if (name === 'search_vaults') return { vaults: search(snap, String(args.query ?? '')).slice(0, 20) };
  if (name === 'vault') {
    const key = vkey(chainOf(args.chain), String(args.address));
    const meta = snap.vaults.get(key);
    if (!meta) return { tracked: false, note: 'Proviso does not track this vault (under $500k or no stated text). Use live_check to check it now.' };
    const versions = snap.texts.get(key) ?? [];
    const current = versions.at(-1);
    const results = snap.results.filter(r => vkey(r.chainId, r.vault.address) === key);
    return { tracked: true, vault: meta, statedText: current?.text ?? null, textHash: current?.hash ?? null, terms: current ? snap.rules.get(current.hash)?.rules ?? null : null,
      queued: results.filter(r => !r.superseded && (r.state === 'waiting' || r.state === 'can_take_effect')).map(brief), capsNow: lentNow(snap, meta.chain, meta.address),
      history: results.map(r => ({ ...brief(r), outcomes: r.outcomes })), textVersions: versions.map(v => ({ hash: v.hash, firstSeen: v.firstSeen })), note: PERMISSION };
  }
  if (name === 'check_result') {
    const r = snap.results.find(x => x.hash === args.hash);
    if (!r) throw new Error('No recorded result with that hash.');
    return { ...brief(r), previousHash: r.prev, textHash: r.textHash, model: r.model, ruleVersion: r.ruleVersion, factsHash: r.facts,
      tx: r.tx, outcomes: r.outcomes, capNow: r.capNow, terms: snap.rules.get(r.textHash)?.rules ?? null, note: PERMISSION };
  }
  throw new Error(`Unknown tool: ${name}`);
}

async function readJson(req: IncomingMessage) {
  let s = '';
  for await (const chunk of req) { s += chunk; if (s.length > 100_000) throw new Error('body too large'); }
  return JSON.parse(s);
}

export async function mcp(req: IncomingMessage, res: ServerResponse, liveCheck: (address: string, chainId: number) => Promise<LiveCheck>, wallet: Wallet) {
  const send = (status: number, body?: unknown) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(body === undefined ? undefined : JSON.stringify(body));
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(405, { error: 'POST JSON-RPC messages to /mcp.' }); }
  let msg: any;
  try { msg = await readJson(req); } catch { return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  if (Array.isArray(msg)) return send(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one message per request.' } });
  if (msg.id === undefined || msg.id === null) return send(202); // notifications need no answer
  const ok = (result: unknown) => send(200, { jsonrpc: '2.0', id: msg.id, result });
  const fail = (code: number, message: string) => send(200, { jsonrpc: '2.0', id: msg.id, error: { code, message } });
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return ok({ protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'proviso', version: '1.0.0' },
        instructions: 'Proviso checks what a Morpho Vault V2 has queued against what the vault says it lends against. Results are Outside (outside the stated text), Within, or No call. A queued cap is permission to lend, not an allocation.' });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = msg.params?.name;
      if (!TOOLS.some(t => t.name === name)) return fail(-32602, `Unknown tool: ${name}`);
      try {
        const data = await call(name, msg.params?.arguments ?? {}, liveCheck, wallet);
        return ok({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: (e as Error).message }], isError: true });
      }
    }
    default: return fail(-32601, `Method not found: ${msg.method}`);
  }
}
