import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { load, search, vkey, recordFile, queuedTime, holdings, stats, chainOf, target, freeNow } from './data.ts';
import { positions } from './morpho.ts';
import type { Position } from './morpho.ts';
import type { VaultMeta } from './data.ts';
import { checkVault, policyArg } from './check.ts';
import type { LiveCheck } from './check.ts';
import { apiCheck } from './api.ts';
import { pay } from './kite.ts';
import { mcp } from './mcp.ts';
import { home, vaultPage, checkPage, historyPage, docsPage, apiPage, searchPage, walletPage, errorPage, vaultPath, network } from './pages.ts';

const PORT = Number(process.env.PORT ?? 8080);
const EVERY = 15 * 60_000;
// A bare address in the search box is looked for on these three only: each look is a live check, and they share the model-call limit.
const SEARCHED = [8453, 1, 747474];

// In the container, data/ is a volume. Preserve the existing seed and watcher lifecycle.
if (existsSync('seed')) {
  if (!existsSync('data/proviso.db')) cpSync('seed', 'data', { recursive: true });
  cpSync('seed/tokens.json', 'data/tokens.json');
}
let watcher: ReturnType<typeof spawn> | undefined;
let watchTimer: ReturnType<typeof setTimeout> | undefined;
let stopping = false;
function watch() {
  watcher = spawn(process.execPath, ['src/watch.ts'], { stdio: 'inherit' });
  watcher.on('error', () => console.error('Watcher could not start.'));
  watcher.on('close', code => {
    if (code) console.error(`Watcher exited with ${code}.`);
    if (!stopping) watchTimer = setTimeout(watch, EVERY);
  });
}
// WATCH=0 serves pages from the local data without reading Morpho or writing to the record, for working on pages.
if (process.env.WATCH !== '0') watch();

// One in-flight request per vault. Reserve model slots before awaiting Morpho so
// concurrent vaults cannot pass the hourly ceiling together. Failed runs keep a
// reservation conservatively because checkVault may have reached SERV already.
// A text is read two or three times and a term kept when two reads agree, and before a go ahead its reading gets a second pass of
// two to four calls, so a new text needs up to seven. A check reserves seven slots, fourteen with the caller's rule (the vault's text
// and the rule), and frees the ones it did not use. Sixty calls an hour for all free checks together is about ten new texts or rules.
type Cached = { started: number; pending?: Promise<LiveCheck>; result?: LiveCheck; error?: string };
const checks = new Map<string, Cached>();
const calls: { at: number; pending: boolean }[] = [];
async function liveCheck(address: string, chainId: number, policy: string | null = null): Promise<LiveCheck> {
  const now = Date.now(), key = policy ? `${vkey(chainId, address)}|${policy}` : vkey(chainId, address);
  for (const [k, entry] of checks) if (!entry.pending && now - entry.started > 3_600_000) checks.delete(k);
  const old = checks.get(key);
  if (old?.pending) return old.pending;
  if (old && now - old.started < 60_000) {
    if (old.result) return old.result;
    throw new Error(old.error ?? 'Live check unavailable');
  }
  for (let i = calls.length - 1; i >= 0; i--) if (!calls[i].pending && now - calls[i].at >= 3_600_000) calls.splice(i, 1);
  const slots: { at: number; pending: boolean }[] = [];
  while (slots.length < (policy ? 14 : 7) && calls.length < 60) { const slot = { at: now, pending: true }; calls.push(slot); slots.push(slot); }
  const cached: Cached = { started: now };
  checks.set(key, cached);
  cached.pending = checkVault(address, chainId, { allowModel: slots.length, policy }).then(result => {
    slots.forEach((slot, i) => {
      slot.pending = false;
      slot.at = Date.now();
      if (i >= result.modelCalls) calls.splice(calls.indexOf(slot), 1);
    });
    cached.result = result;
    return result;
  }).catch(error => {
    for (const slot of slots) { slot.pending = false; slot.at = Date.now(); }
    cached.error = /SERV/i.test(String(error)) ? 'SERV could not complete this check. Try again after one minute.' : 'Morpho could not be read. Try again after one minute.';
    throw new Error(cached.error);
  }).finally(() => { cached.pending = undefined; });
  return cached.pending;
}
// A check paid for on OpenServ's market (the MCP market key): no limit, and it may buy missing records like POST /api/check.
const paidCheck = (address: string, chainId: number, policy: string | null = null) => checkVault(address, chainId, { policy, pay: url => pay(url, 30_000) });
// Wallet reads: no model, but they reach Morpho, so one in-flight read per wallet for a minute and at most 30 new reads a minute.
// The address is held in memory for that minute and nowhere else.
const wallets = new Map<string, { at: number; read: Promise<Position[]> }>();
const lookups: number[] = [];
function walletRead(address: string, chains: number[]): Promise<Position[]> {
  const now = Date.now(), key = address.toLowerCase();
  for (const [k, w] of wallets) if (now - w.at > 60_000) wallets.delete(k);
  const old = wallets.get(key);
  if (old) return old.read;
  while (lookups.length && now - lookups[0] > 60_000) lookups.shift();
  if (lookups.length >= 30) return Promise.reject(new Error('Too many wallet lookups right now. Try again in a minute.'));
  lookups.push(now);
  const read = positions(address, chains).catch(() => { wallets.delete(key); throw new Error('Morpho could not be read. Try again after one minute.'); });
  wallets.set(key, { at: now, read });
  return read;
}
// ponytail: the networks are those of the tracked vaults plus Base, Ethereum and Katana; a vault on any other chain is missed until Proviso tracks one there.
const walletChains = (snap: ReturnType<typeof load>) => [...new Set([...SEARCHED, ...[...snap.vaults.values()].map(v => v.chain)])];
const liveMeta = (r: LiveCheck): VaultMeta => ({ chain: r.vault!.chainId, network: r.vault!.chain, address: r.vault!.address, name: r.vault!.name, curator: r.vault!.curator, asset: r.vault!.asset.symbol, decimals: r.vault!.asset.decimals });
const TYPES: Record<string, string> = { '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jsonl': 'application/x-ndjson', '.ots': 'application/octet-stream' };
function staticFile(root: string, relative: string) {
  const base = realpathSync(root), target = resolve(base, relative);
  if (!target.startsWith(base + sep) || !existsSync(target)) return null;
  const real = realpathSync(target);
  return real.startsWith(base + sep) && statSync(real).isFile() ? real : null;
}
const server = createServer(async (req, res) => {
  const html = (status: number, body: string) => res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(req.method === 'HEAD' ? undefined : body);
  const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body));
  const redirect = (path: string) => res.writeHead(303, { location: path, 'cache-control': 'no-store' }).end();
  try {
    const url = new URL(req.url ?? '/', 'http://localhost'), path = decodeURIComponent(url.pathname);
    const wallet = path.match(/^\/wallets\/(0x[0-9a-fA-F]{40})$/);
    // The network is Morpho's name for it, lower case (some have a space, as in op mainnet), or the chain id.
    const route = path.match(/^\/vaults\/([a-z0-9 -]+)\/(0x[0-9a-fA-F]{40})(\/check)?$/);
    if ((path === '/api/check' || path === '/v1/check') && req.method === 'POST') return await apiCheck(req, res);
    if (path === '/mcp') return await mcp(req, res, liveCheck, async address => { const snap = load(), chains = walletChains(snap); return holdings(snap, await walletRead(address, chains)); }, paidCheck);
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (!read && !(req.method === 'POST' && route?.[3])) {
      res.setHeader('Allow', 'GET, HEAD');
      return html(405, errorPage('Method not allowed', 'This page accepts GET requests.'));
    }
    if (read) {
      if (path === '/app.css' || path === '/app.js' || path.startsWith('/media/') || path.startsWith('/proofs/')) {
        const file = path.startsWith('/proofs/') ? staticFile('proofs', path.slice(8)) : staticFile('web', path.slice(1));
        if (!file) return html(404, errorPage('File not found', 'That file is not available.'));
        return res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=300', 'x-content-type-options': 'nosniff' }).end(req.method === 'HEAD' ? undefined : readFileSync(file));
      }
      if (path === '/llms.txt') return res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'max-age=300' }).end(req.method === 'HEAD' ? undefined : readFileSync('web/llms.txt'));
      if (path === '/history.jsonl') return res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'content-disposition': 'attachment; filename="history.jsonl"' }).end(req.method === 'HEAD' ? undefined : recordFile());
      if (path === '/docs') return html(200, docsPage());
      if (path === '/api') return html(200, apiPage());
      if (path === '/api/stats') return json(200, stats(undefined, load()));
    }
    // Unknown paths, including the retired mockup, do not depend on the database.
    if (!route && !wallet && !['/', '/history', '/search'].includes(path) && !/^\/checks\/[a-f0-9]{64}$/.test(path)) return html(404, errorPage('Page not found', 'There is no page at this address.'));
    const snap = load();
    if (path === '/') return html(200, home(snap));
    if (wallet) {
      const chains = walletChains(snap);
      try { return html(200, walletPage(snap, wallet[1], holdings(snap, await walletRead(wallet[1], chains)), chains.length)); }
      catch (e) { res.setHeader('Retry-After', '60'); return html(503, errorPage('Wallet lookup unavailable', (e as Error).message)); }
    }
    if (path === '/history') return html(200, historyPage(snap, url.searchParams.get('result')));
    if (path.startsWith('/checks/')) {
      const result = snap.results.find(r => r.hash === path.slice(8));
      return result ? html(200, checkPage(snap, result, await queuedTime(result.chainId, result.tx))) : html(404, errorPage('Check not found', 'This hash is not a verdict in the record.'));
    }
    if (path === '/search') {
      const query = (url.searchParams.get('q') ?? '').trim();
      if (query.length > 200) return html(400, errorPage('Search too long', 'Use a vault name or its full 0x address.'));
      // A rule typed beside the search runs the check with it on the vault page, and rides along on a results page.
      const rule = (url.searchParams.get('policy') ?? '').trim(), then = rule ? `?check=1&policy=${encodeURIComponent(rule)}` : '';
      const matches = search(snap, query);
      if (matches.length === 1) return redirect(vaultPath(matches[0]) + then);
      if (!matches.length && /^0x[0-9a-f]{40}$/i.test(query)) {
        // These independent reads all use the same limiter as the vault buttons.
        const reads = await Promise.allSettled(SEARCHED.map(chain => liveCheck(query, chain)));
        const found = reads.flatMap(r => r.status === 'fulfilled' && r.value.vault ? [liveMeta(r.value)] : []);
        if (found.length === 1) return redirect(vaultPath(found[0]) + then);
        if (found.length > 1) return html(200, searchPage(snap, query, found, rule));
        if (reads.some(r => r.status === 'rejected')) return html(503, errorPage('Search unavailable', 'Morpho could not be read on every network. No absence has been confirmed. Try again in a minute.'));
        return redirect(`/wallets/${query}`); // not a vault, so read it as a wallet
      }
      return html(200, searchPage(snap, query, matches, rule));
    }
    if (route) {
      const [, net, address, action] = route;
      const stored = [...snap.vaults.values()].find(v => (network(v.network) === net || String(v.chain) === net) && v.address.toLowerCase() === address.toLowerCase());
      const chainId = stored?.chain ?? chainOf(net);
      if (!chainId) return html(404, errorPage('Network not found', 'Search by name to find a tracked vault, or use a network Proviso tracks, such as base or ethereum, or its chain id.'));
      if (action) {
        if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(405, { error: 'Use POST to run this check.' }); }
        if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) return json(403, { error: 'Run this check from the vault page.' });
        // This route is the web page's, free for people. Once the free period ends, a call that doesn't come from the page (a browser
        // names its origin on every POST) is an agent's, and an agent's check is the paid one.
        // ponytail: a header anyone can set, so it marks the route rather than guards it; the shared hourly limit still applies.
        if (!req.headers.origin && !freeNow()) return json(402, { error: 'This route serves the vault page. An agent’s check costs $0.02: POST /api/check with the same chain and address, or use the MCP tool deposit_check.' });
        // An optional JSON body {"policy": "…"}: the caller's own rule. No body, or an empty one, is a check without a rule.
        // A body may also name the vault, with "chain" and "address" (or "chainId" and "vault") as everywhere else; it then wins over the page address.
        let policy: string | null, vault = { chainId, address };
        try {
          let body = '';
          for await (const chunk of req) { body += chunk; if (body.length > 10_000) throw new Error('The body is too large.'); }
          const input = body.trim() ? JSON.parse(body) : {};
          if (['chain', 'chainId', 'address', 'vault'].some(k => input?.[k] !== undefined)) vault = target(input);
          policy = policyArg(input?.policy);
        } catch (e) { return json(400, { error: e instanceof SyntaxError ? 'Send JSON: {"policy": "your rule in plain words"}, or no body.' : (e as Error).message }); }
        try { return json(200, await liveCheck(vault.address, vault.chainId, policy)); }
        catch (e) { res.setHeader('Retry-After', '60'); return json(503, { error: (e as Error).message, at: new Date().toISOString() }); }
      }
      const cached = checks.get(vkey(chainId, address));
      let live = cached && Date.now() - cached.started < 60_000 ? cached.result : undefined;
      let failure: string | undefined;
      if (!stored || url.searchParams.get('check') === '1') {
        try { live = await liveCheck(address, chainId, policyArg(url.searchParams.get('policy') ?? undefined)); }
        catch (e) { failure = (e as Error).message; }
      }
      if (!stored && !live?.vault) return html(failure ? 503 : 404, errorPage(failure ? 'Live check unavailable' : 'No Morpho vault at this address', failure ?? `Morpho has no vault here on ${net}.`));
      if (stored && live && !live.vault) failure = 'Morpho returned no vault at this address. The stored snapshot is shown.';
      const usable = live?.vault ? live : undefined;
      // Live checks may add terms to the existing cache; reload to show them.
      return html(200, vaultPage(usable ? load() : snap, stored ?? liveMeta(usable!), usable, failure, (url.searchParams.get('policy') ?? '').trim()));
    }
  } catch (e) {
    console.error(`Page read failed: ${(e as Error).name}`);
    if (req.method === 'POST') return json(503, { error: 'Proviso could not read its data. Try again in a minute.', at: new Date().toISOString() });
    return html(e instanceof URIError ? 400 : 503, errorPage(e instanceof URIError ? 'Invalid address' : 'Data unavailable', e instanceof URIError ? 'The page address could not be read.' : 'Proviso could not read its stored data. Try again in a minute.'));
  }
});
server.listen(PORT, () => console.log(`proviso on :${PORT}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => {
  stopping = true;
  clearTimeout(watchTimer);
  watcher?.kill('SIGTERM');
  server.close();
  server.closeAllConnections();
});
