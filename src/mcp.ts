import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { load, search, vkey, lentNow, rulesOf, target, freeNow, CHAINS, FREE_UNTIL, type Result, type Holding } from './data.ts';
import { policyArg, type LiveCheck } from './check.ts';
import { ACCEPTS } from './api.ts';

// Proviso as an MCP server over Streamable HTTP at /mcp: JSON-RPC requests in, JSON responses out, no session.
// Read-only. The tools that read the record are free. Live checks are free for agents until FREE_UNTIL and share the website's limits;
// from then they are paid at POST /api/check. A request carrying the market key (?key=, MARKET_KEY) was paid on OpenServ's listing:
// it is never gated, never counts against the free limit, and its checks may buy missing records like the paid route.
const PUBLIC = (process.env.PUBLIC_URL ?? 'https://proviso.timidan.xyz').replace(/\/$/, '');
const MARKET = 'https://platform.openserv.ai/workspace/paywall/08aad2b0042a454f842a1975bcf9fcbf';
const FREE_DAY = new Date(FREE_UNTIL).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const PRICE = `Live checks are free for agents until ${FREE_DAY}, 00:00 UTC. From then a live check for an agent costs $0.02: POST ${PUBLIC}/api/check over x402, or buy "Proviso vault check" on OpenServ's x402 Agent Market. The tools that read the record stay free.`;
const digest = (s: string) => createHash('sha256').update(s).digest();
const marketKey = (req: IncomingMessage) => {
  const want = process.env.MARKET_KEY, got = new URL(req.url ?? '/', 'http://x').searchParams.get('key');
  return !!want && got !== null && timingSafeEqual(digest(got), digest(want));
};

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const PERMISSION = 'A queued cap is permission to lend, not an allocation.';
const WORDS: Record<string, string> = { outside: 'Outside: outside the stated text', within: 'Within the stated text', no_call: 'No call' };

// chain and address are the names to use; chainId and vault, the older spellings, are still accepted, so neither pair is marked required here.
// A call without one of each fails with a message that says what to send (target in data.ts).
const address = { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$', description: 'Vault address. Required, unless name is given.' };
const name = { type: 'string', description: 'Instead of chain and address: the name of a vault Proviso tracks, such as "Gauntlet USDC RWA". If more than one vault matches, the reply lists them.' };
const chain = { type: ['string', 'integer'], description: `Required. Morpho's network name or the chain id: ${Object.entries(CHAINS).map(([id, name]) => `${name.toLowerCase()} (${id})`).join(', ')}. Short names such as arbitrum, op and eth work too.` };
const older = { chainId: { type: ['string', 'integer'], description: 'Older spelling of chain' }, vault: { type: 'string', description: 'Older spelling of address' } };
const policy = { type: 'string', maxLength: 400, description: 'Optional. Your own rule for the collateral, in plain words, at most 400 characters, for example "Only Bitcoin wrappers and staked ETH." Every token is also compared with it.' };
type LiveFn = (address: string, chainId: number, policy?: string | null) => Promise<LiveCheck>;
// A vault given by name: the one tracked vault that matches it, or a reply that lists the matches.
function named(args: any): { args: any } | { reply: object } {
  if (typeof args?.name !== 'string' || !args.name.trim() || args.address || args.vault) return { args };
  const found = search(load(), args.name.trim()).map(v => ({ name: v.name, chain: v.network.toLowerCase(), address: v.address }));
  const exact = found.filter(v => v.name.toLowerCase() === args.name.trim().toLowerCase()), one = exact.length === 1 ? exact : found;
  return one.length === 1 ? { args: { ...args, chain: one[0].chain, address: one[0].address } }
    : { reply: { answer: null, message: found.length ? `${found.length} tracked vaults match "${args.name}". Send the chain and address of one.` : `No tracked vault matches "${args.name}". Send its chain and address.`, matches: found.slice(0, 10) } };
}
const TOOLS = [
  { name: 'queued_now', description: 'Every queued collateral cap increase Proviso is following, soonest first, with its result against the vault\'s stated text and what has happened since.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'search_vaults', description: 'Find Morpho Vault V2s Proviso tracks by name or address. Look-alike letters are folded, so "K3" finds "К3".',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'vault', description: 'One tracked vault: its stated text, the terms SERV pulled out of it, its queued changes with results, its caps and amount lent, and its history.',
    inputSchema: { type: 'object', properties: { chain, address, ...older } } },
  { name: 'wallet', description: 'The Morpho vaults (V2 and V1) a wallet holds, with the amount held, the terms each vault\'s text states, any queued change still waiting, and any collateral lent outside the stated text. Read from Morpho, not stored.',
    inputSchema: { type: 'object', properties: { address: { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$', description: 'Wallet address' } }, required: ['address'] } },
  { name: 'check_result', description: 'One recorded result by its hash: the clause, the token, the transaction, how it was decided, and what happened after the wait.',
    inputSchema: { type: 'object', properties: { hash: { type: 'string', pattern: '^[0-9a-f]{64}$' } }, required: ['hash'] } },
  { name: 'deposit_check', description: `Before depositing into a Morpho vault (V2 or V1), check it now and get one answer: HOLD if a token its curator has queued, a token with a cap in effect, or a token it lends against now is outside the vault\'s stated text, with the amount lent against it and its share of the vault; NO CALL if Proviso can\'t vouch for it (a token it can\'t place, no stated text or one that names no limit it can test, lending through another vault, or cap increases with no wait); otherwise GO AHEAD, given only after a second SERV pass confirms the reading leaves nothing out, and which covers only the match between collateral and words, not loan-to-value limits, oracles, liquidity or the vault\'s other roles and timelocks. With \`policy\`, your own rule in plain words, each token is also compared with it: HOLD if a token is outside your rule too, NO CALL if your rule names no limit Proviso can check or a token can\'t be placed against it, and GO AHEAD when every token is within your rule and none is outside the vault\'s text, even if the vault\'s text names no limit. Same limit as live_check. ${PRICE}`,
    inputSchema: { type: 'object', properties: { chain, address, name, policy, ...older } } },
  { name: 'live_check', description: `Check one vault now against its stated text, step by step, with the same answer as deposit_check (answer, message, reasons) and every queued change, cap in effect and token lent. Nothing is recorded. Limited to one run per vault per minute; the paid route POST /api/check has no limit. With \`policy\`, your own rule, the reply adds the terms SERV pulled out of it and each token\'s result against it (\`mine\`). ${PRICE}`,
    inputSchema: { type: 'object', properties: { chain, address, name, policy, ...older } } },
];

const brief = (r: Result) => ({ hash: r.hash, vault: r.vault.name, address: r.vault.address, network: r.chain, curator: r.curator,
  collateral: r.token, result: WORDS[r.verdict] ?? r.verdict, clause: r.clause || null, reason: r.reason, queuedCap: r.caps,
  canTakeEffect: r.validFrom, state: r.state, recorded: r.at });

// After the free period, what a live tool answers an agent that has not paid: a normal result, not an error.
const paymentRequired = (chain: number, address: string, policy: string | null) => ({ answer: null, paymentRequired: true, freeUntil: FREE_UNTIL,
  message: `Free live checks for agents ended on ${FREE_DAY}. A live check for an agent now costs $0.02. Send POST ${PUBLIC}/api/check with the same chain, address and optional policy, paid over x402 in USDC on Base or USDC.e on the Kite chain, or buy "Proviso vault check" on OpenServ's x402 Agent Market. The tools that read the record stay free.`,
  pay: { price: '$0.02', method: 'POST', url: `${PUBLIC}/api/check`, body: { chain, address, ...(policy ? { policy } : {}) }, networks: ACCEPTS.map(a => ({ network: a.network, asset: a.asset, token: a.extra.name })), market: MARKET } });

type Wallet = (address: string) => Promise<Holding[]>;
async function call(name: string, args: any, liveCheck: LiveFn, wallet: Wallet, paid: boolean) {
  if (name === 'deposit_check' || name === 'live_check') {
    const n = named(args);
    if ('reply' in n) return n.reply;
    args = n.args;
  }
  if ((name === 'deposit_check' || name === 'live_check') && !paid && !freeNow()) {
    const { address, chainId } = target(args);
    return paymentRequired(chainId, address, policyArg(args.policy));
  }
  const free = paid ? {} : { freeUntil: FREE_UNTIL };
  if (name === 'deposit_check') {
    const { address, chainId } = target(args), result = await liveCheck(address, chainId, policyArg(args.policy));
    if (!result.vault) return { answer: null, message: `No Morpho vault at ${address} on that chain.`, ...free };
    // The answer names who read what: the terms SERV pulled out of the vault's text, and where the money sits against them.
    return { answer: result.answer, message: result.message, reasons: result.reasons, vault: result.vault.name, checkedAt: result.at,
      terms: result.terms.map(t => ({ quote: t.quote, kind: t.kind })), readBy: `${result.model}; code checks every quote and makes every comparison`,
      ...(result.shares ? { percentOfVaultLent: result.shares } : {}), ...(result.sharesByRule ? { percentOfVaultLentByRule: result.sharesByRule } : {}),
      ...(result.steps?.some(st => st.label.startsWith('Asked whether')) ? { secondPass: result.steps.filter(st => st.label.startsWith('Asked whether')).map(st => `${st.label}: ${st.detail}`) } : {}),
      ...(result.policy ? { policy: result.policy.text, policyTerms: result.policy.terms } : {}),
      page: `${PUBLIC}/vaults/${encodeURIComponent(result.vault.chain.toLowerCase())}/${result.vault.address}`, note: PERMISSION, ...free };
  }
  if (name === 'live_check') {
    const { address, chainId } = target(args), result = await liveCheck(address, chainId, policyArg(args.policy));
    return { ...result, note: `${PERMISSION} Live checks are not recorded.`, ...free };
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
    const { address, chainId } = target(args), key = vkey(chainId, address);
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
      tx: r.tx, outcomes: r.outcomes, capNow: r.capNow, terms: rulesOf(snap, r)?.rules ?? null, note: PERMISSION };
  }
  throw new Error(`Unknown tool: ${name}`);
}

async function readJson(req: IncomingMessage) {
  let s = '';
  for await (const chunk of req) { s += chunk; if (s.length > 100_000) throw new Error('body too large'); }
  return JSON.parse(s);
}

// liveCheck is the free, limited check; paidCheck is the one a market-key request uses.
export async function mcp(req: IncomingMessage, res: ServerResponse, liveCheck: LiveFn, wallet: Wallet, paidCheck: LiveFn) {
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
        instructions: 'Proviso checks the collateral a Morpho vault (V2 or V1) has queued, has a cap in effect for, and lends against now with the vault\'s own stated text. Each token is Outside (outside the stated text), Within, or No call. Before a deposit, deposit_check answers HOLD when a token that is queued, has a cap in effect, or is lent against is outside the stated text; NO CALL when Proviso cannot vouch (a token it cannot place, no stated text, lending through another vault it does not read, or cap increases with no wait); GO AHEAD otherwise. deposit_check and live_check also take an optional `policy`, the caller\'s own rule in plain words, and compare every token with it the same way. A queued cap is permission to lend, not an allocation. Proviso tracks and records Vault V2s; a V1 vault is checked live only. ' + PRICE });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = msg.params?.name;
      if (!TOOLS.some(t => t.name === name)) return fail(-32602, `Unknown tool: ${name}`);
      try {
        const paid = marketKey(req), data = await call(name, msg.params?.arguments ?? {}, paid ? paidCheck : liveCheck, wallet, paid);
        return ok({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: (e as Error).message }], isError: true });
      }
    }
    default: return fail(-32601, `Method not found: ${msg.method}`);
  }
}
