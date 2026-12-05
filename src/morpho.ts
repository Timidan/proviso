export type Vault = { name: string; address: string; chainId: number; chain: string; curator: string; asset: { symbol: string; decimals: number }; text: string; kind?: 'v1' | 'v2' };
export type Change = { tx: string; validAt: number; token: { symbol: string; address: string }; capId: string; functions: string[]; caps: Record<string, string> };
export type Cap = { absolute: string; relative: string; allocation: string; kind?: string; token?: { symbol: string; address: string } };
export type AfterWait = 'waiting' | 'can_take_effect' | 'took_effect' | 'withdrawn';

async function gql(query: string, variables: object = {}, fast = false): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const response = await fetch('https://api.morpho.org/graphql', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(fast ? 8000 : 60_000) });
      const body = await response.json() as any;
      if (!response.ok || body.errors) throw new Error(`Morpho ${response.status} ${JSON.stringify(body.errors ?? '').slice(0, 200)}`);
      return body.data;
    } catch (e) {
      if (fast || i >= 3) throw e;
      await new Promise(r => setTimeout(r, 2000 * (i + 1)));
    }
  }
}

// V2 vaults at or above minUsd that publish a text. The list query is light; queued changes are fetched per vault (complexity limit).
export async function vaults(minUsd: number): Promise<Vault[]> {
  const out: Vault[] = [];
  for (let skip = 0; ; skip += 200) {
    const d = await gql(`query($skip:Int!,$min:Float!){ vaultV2s(first:200, skip:$skip, orderBy:TotalAssetsUsd, orderDirection:Desc, where:{totalAssetsUsd_gte:$min}){
      items{ name address chain{id network} asset{symbol decimals} metadata{description} curators{items{name}} } } }`, { skip, min: minUsd });
    const items = d.vaultV2s.items as any[];
    for (const x of items) {
      const text = x.metadata?.description;
      if (typeof text === 'string' && text.trim()) out.push({ name: x.name, address: x.address, chainId: x.chain.id, chain: x.chain.network,
        curator: x.curators.items.map((c: any) => c.name).join(', '), asset: { symbol: x.asset.symbol, decimals: x.asset.decimals }, text });
    }
    if (items.length < 200) return out;
  }
}

// One vault, any size, for a live check: a Vault V2, else a Vault V1 (MetaMorpho). Null when Morpho has neither at that address.
// A V1 vault is only read live; the watcher tracks V2 vaults.
export async function vault(address: string, chainId: number): Promise<Vault | null> {
  const missing = (e: unknown) => { if (/NOT_FOUND|No results/i.test(String(e))) return {}; throw e; };
  const d = await gql(`query($a:String!,$c:Int!){ vaultV2ByAddress(address:$a, chainId:$c){ name address chain{id network} asset{symbol decimals}
    metadata{description} curators{items{name}} } }`, { a: address, c: chainId }).catch(missing);
  const x = d.vaultV2ByAddress;
  if (x) return { name: x.name, address: x.address, chainId: x.chain.id, chain: x.chain.network, curator: x.curators.items.map((c: any) => c.name).join(', '),
    asset: { symbol: x.asset.symbol, decimals: x.asset.decimals }, text: x.metadata?.description ?? '', kind: 'v2' };
  const y = (await gql(`query($a:String!,$c:Int!){ vaultByAddress(address:$a, chainId:$c){ name address chain{id network} asset{symbol decimals}
    metadata{description} state{ curators{name} } } }`, { a: address, c: chainId }).catch(missing)).vaultByAddress;
  return y ? { name: y.name, address: y.address, chainId: y.chain.id, chain: y.chain.network, curator: (y.state?.curators ?? []).map((c: any) => c.name).join(', '),
    asset: { symbol: y.asset.symbol, decimals: y.asset.decimals }, text: y.metadata?.description ?? '', kind: 'v1' } : null;
}

// Every pending collateral cap increase, whether or not its wait has ended, and the vault's caps now by cap id.
// Relative and absolute caps from one tx on one token are one change.
// wait: seconds a cap increase must wait, null if Morpho doesn't say. The shorter of the absolute and relative waits: a collateral whose
// other cap is already above zero needs only one raised, so if either kind of increase has no wait, an empty queue is no assurance.
// through: kinds of adapter that lend through another vault, whose collateral this query does not show.
// total: the vault's total assets in loan-asset units, null if Morpho doesn't say.
// unnamed: collateral caps in effect, with nothing lent, that Morpho names no token for (Yearn OG USDC on Ethereum had one on 11 Nov 2026).
// Proviso can't compare a token it can't name, so such a vault gets no call, never a go ahead.
export type Queue = { changes: Change[]; caps: Map<string, Cap>; wait: number | null; through: string[]; total?: string | null; unnamed?: number };
export async function queued(v: { address: string; chainId: number; kind?: 'v1' | 'v2' }): Promise<Queue> {
  if (v.kind === 'v1') return queueV1((await gql(`query($a:String!,$c:Int!){ vaultByAddress(address:$a, chainId:$c){ state{ timelock totalAssets
    allocation{ supplyAssets supplyCap market{ marketId collateralAsset{ symbol address } } }
    pendingConfigs(first:1000){ pageInfo{ countTotal } items{ validAt functionName txHash decodedData{ ... on VaultSetCapPendingData{ supplyCap market{ marketId collateralAsset{ symbol address } } } } } } } } }`,
    { a: v.address, c: v.chainId })).vaultByAddress);
  return queueV2((await gql(`query($a:String!,$c:Int!){ vaultV2ByAddress(address:$a, chainId:$c){ totalAssets timelocks{ functionName duration } adapters(first:1000){ pageInfo{ countTotal } items{ type } }
    caps(first:1000){ pageInfo{ countTotal } items{ id type absoluteCap relativeCap allocation data{ __typename
      ... on MarketV1CapData{ market{ collateralAsset{ symbol address } } }
      ... on CollateralCapData{ collateralToken{ symbol address } } } } }
    pendingConfigs(first:1000){ pageInfo{ countTotal } items{ validAt functionName txHash decodedData{ __typename
    ... on VaultV2IncreaseCapPendingData{ cap config{ id data{ __typename
      ... on MarketV1CapData{ market{ collateralAsset{ symbol address } } }
      ... on CollateralCapData{ collateralToken{ symbol address } } } } } } } } } }`, { a: v.address, c: v.chainId })).vaultV2ByAddress);
}

// A V2 vault's reply as a Queue.
// Missing data is not an empty queue: read as empty, it would pass a vault nobody read. So no vault, no timelocks, no adapters, a list
// Morpho cut short, a cap with an amount missing, money lent against a collateral cap with no token, a market cap in effect with no market,
// or a queued cap increase Morpho could not decode throws, and the check fails and says so. A collateral cap in effect with nothing lent and
// no token is counted in unnamed instead. A market cap whose market has no collateral is the idle market.
const whole = (l: any) => Array.isArray(l?.items) && Number.isInteger(l.pageInfo?.countTotal) && l.items.length >= l.pageInfo.countTotal;
// A market says what its collateral is: a token, or null for the idle market. A market that doesn't say is one Morpho could not read.
const market = (m: any) => !!m && typeof m === 'object' && 'collateralAsset' in m && (m.collateralAsset === null || !!m.collateralAsset.address);
const amount = (n: unknown) => n != null && n !== '' && Number.isFinite(Number(n));
export function queueV2(x: any): Queue {
  if (!x || !Array.isArray(x.timelocks) || !Array.isArray(x.adapters?.items) || !Array.isArray(x.caps?.items) || !Array.isArray(x.pendingConfigs?.items))
    throw new Error('Morpho returned no data for this vault');
  if (![x.adapters, x.caps, x.pendingConfigs].every(whole)) throw new Error('Morpho returned only part of this vault’s caps or queue');
  const lock = (f: string) => Number(x.timelocks.find((t: any) => t.functionName === f)?.duration ?? NaN);
  const shorter = Math.min(lock('increaseAbsoluteCap'), lock('increaseRelativeCap'));
  const wait = Number.isFinite(shorter) ? shorter : null;
  const through = [...new Set<string>(x.adapters.items.map((a: any) => a.type).filter((t: string) => t !== 'MorphoMarketV1'))];
  const caps = new Map<string, Cap>();
  let unnamed = 0;
  for (const c of x.caps.items) {
    const t = c.data?.collateralToken ?? c.data?.market?.collateralAsset;
    if (![c.absoluteCap, c.relativeCap, c.allocation].every(amount)) throw new Error('Morpho returned a cap with an amount missing');
    const live = Number(c.allocation) > 0 || (Number(c.absoluteCap) > 0 && Number(c.relativeCap) > 0);
    // A cap of a kind this code does not read, with money on it or in effect, is exposure nobody compared.
    if (live && !['Adapter', 'Collateral', 'MarketV1'].includes(c.type)) throw new Error('Morpho returned a cap of a kind Proviso does not read');
    if (c.type === 'Collateral' && !t?.address && Number(c.allocation) > 0) throw new Error('Morpho returned a collateral cap with money lent and no token');
    if (live && c.type === 'MarketV1' && !market(c.data?.market)) throw new Error('Morpho returned a market cap in effect that names no market');
    if (live && c.type === 'Collateral' && !t?.address) unnamed++;
    caps.set(c.id, { absolute: String(c.absoluteCap), relative: String(c.relativeCap), allocation: String(c.allocation), kind: c.type,
      token: t?.address ? { symbol: t.symbol, address: t.address } : undefined });
  }
  const changes = new Map<string, Change>();
  for (const p of x.pendingConfigs.items) {
    const data = p.decodedData?.config?.data;
    if (typeof p.functionName !== 'string' || !p.functionName) throw new Error('Morpho returned a queued change with no name');
    if (/^increase(?:absolute|relative)cap$/i.test(p.functionName) && (!data || !amount(p.decodedData.cap) || !['CollateralCapData', 'MarketV1CapData', 'AdapterCapData'].includes(data.__typename)
      || (data.__typename === 'MarketV1CapData' && !market(data.market))))
      throw new Error('Morpho returned a queued cap increase it could not decode');
    const token = data?.collateralToken ?? data?.market?.collateralAsset;
    if (data?.__typename === 'CollateralCapData' && !token?.address) throw new Error('Morpho returned a queued collateral cap with no token');
    if (!token?.address) continue;
    const validAt = Number(p.validAt);
    const key = `${p.txHash}|${token.address.toLowerCase()}`;
    const c = changes.get(key) ?? { tx: p.txHash, validAt, token: { symbol: token.symbol, address: token.address }, capId: p.decodedData.config.id, functions: [], caps: {} };
    c.validAt = Math.min(c.validAt, validAt);
    c.functions.push(p.functionName);
    c.caps[p.functionName] = String(p.decodedData.cap);
    changes.set(key, c);
  }
  return { changes: [...changes.values()], caps, wait, through, total: x.totalAssets == null ? null : big(x.totalAssets), unnamed };
}

// Below one hundred-thousandth of the vault's total assets is dust left behind, not lending (two $350M vaults carry 1 wei against WETH).
// Relative, not one unit of the loan asset: 0.9 WETH is not dust. With no total, nothing is dust.
export const aboveDust = (allocation: string, total?: string | null) => Number(allocation) > 0 && (total == null || Number(allocation) * 1e5 >= Number(total));

// A V1 vault's reply as a Queue. Each market is a MarketV1 cap; a collateral's cap is the sum over its markets. V1 has no relative
// cap, so relative is 100% (1e18). A pending cap is an absolute increase (lowering a V1 cap is instant). The idle market has no collateral
// and is skipped. Nothing lends through another vault. Pending timelock, guardian and market removals are not read, as for V2.
const ALL = '1000000000000000000';
export function queueV1(x: any): Queue {
  // No allocation list or queue is missing data, not an empty vault, as for V2.
  if (!x?.state || !Array.isArray(x.state.allocation) || !Array.isArray(x.state.pendingConfigs?.items)) throw new Error('Morpho returned no data for this vault');
  if (!whole(x.state.pendingConfigs)) throw new Error('Morpho returned only part of this vault’s queue');
  const caps = new Map<string, Cap>();
  for (const a of x.state.allocation) {
    // An allocation with no market, or no amounts, is one Morpho could not read, not the idle market (a market with no collateral).
    if (!market(a.market) || !amount(a.supplyAssets) || !amount(a.supplyCap)) throw new Error('Morpho returned an allocation with no market or amount');
    const t = a.market.collateralAsset;
    if (!t?.address) continue;
    const token = { symbol: t.symbol, address: t.address };
    caps.set(a.market.marketId, { absolute: big(a.supplyCap), relative: ALL, allocation: big(a.supplyAssets), kind: 'MarketV1', token });
    const key = `collateral:${t.address.toLowerCase()}`, sum = caps.get(key);
    caps.set(key, { absolute: String(BigInt(sum?.absolute ?? 0) + BigInt(big(a.supplyCap))), relative: ALL,
      allocation: String(BigInt(sum?.allocation ?? 0) + BigInt(big(a.supplyAssets))), kind: 'Collateral', token });
  }
  const changes: Change[] = [];
  for (const p of x.state.pendingConfigs.items) {
    if (typeof p.functionName !== 'string' || !p.functionName) throw new Error('Morpho returned a queued change with no name');
    if (p.functionName === 'SetCap' && (!market(p.decodedData?.market) || !amount(p.decodedData.supplyCap))) throw new Error('Morpho returned a queued cap it could not decode');
    const t = p.decodedData?.market?.collateralAsset;
    if (p.functionName !== 'SetCap' || !t?.address) continue;
    changes.push({ tx: p.txHash, validAt: Number(p.validAt), token: { symbol: t.symbol, address: t.address }, capId: p.decodedData.market.marketId,
      functions: ['SetCap'], caps: { IncreaseAbsoluteCap: big(p.decodedData.supplyCap) } });
  }
  const wait = x.state.timelock == null ? NaN : Number(x.state.timelock);
  return { changes, caps, wait: Number.isFinite(wait) ? wait : null, through: [], total: x.state.totalAssets == null ? null : big(x.state.totalAssets) };
}
// Morpho sends amounts as JSON numbers or strings; a number past 1e21 would print as 1e+21.
const big = (n: unknown) => typeof n === 'number' ? BigInt(n).toString() : String(n ?? 0);

// What happened to a recorded change. Still pending: waiting or can take effect. Gone: took effect if the cap now
// holds the queued value (the absolute cap when one was queued), otherwise withdrawn.
export function afterWait(pending: Change | undefined, cap: Cap | undefined, queuedCaps: Record<string, string>, now: number): AfterWait {
  if (pending) return pending.validAt > now ? 'waiting' : 'can_take_effect';
  const abs = queuedCaps.IncreaseAbsoluteCap;
  return cap && (abs !== undefined ? cap.absolute === abs : cap.relative === queuedCaps.IncreaseRelativeCap) ? 'took_effect' : 'withdrawn';
}

// Token logos from Morpho's own list, keyed chain:address. A logo Morpho also gives another token with the same symbol on the same
// chain doesn't tell them apart (K3's "Aero" at 0x3f5b… carries Aerodrome's logo), so those tokens get none.
export async function logos(addresses: string[]): Promise<Map<string, string>> {
  // The API refuses lists much over 100, so ask in hundreds.
  const items = async (vars: string, where: string, list: string[], v: object = {}) => {
    const out: any[] = [];
    for (let i = 0; i < list.length; i += 100) out.push(...(await gql(`query(${vars}){ assets(first: 1000, where: ${where}) { items { address symbol logoURI chain { id } } } }`, { ...v, a: list.slice(i, i + 100) })).assets.items);
    return out;
  };
  const found = await items('$a:[String!]', '{ address_in: $a }', [...new Set(addresses.map(a => a.toLowerCase()))]);
  const peers = await items('$a:[String!],$c:[Int!]', '{ symbol_in: $a, chainId_in: $c }', [...new Set(found.map(i => i.symbol as string))], { c: [...new Set(found.map(i => i.chain.id))] });
  const shared = (i: any) => peers.some(p => p.chain.id === i.chain.id && p.logoURI === i.logoURI && p.address.toLowerCase() !== i.address.toLowerCase());
  return new Map(found.filter(i => i.logoURI && !shared(i)).map(i => [`${i.chain.id}:${i.address.toLowerCase()}`, i.logoURI]));
}

// Every Morpho vault (V2 and V1) a wallet holds, on the given chains, in one request. The API returns an empty list for a wallet with none.
// Read for a visitor's page, so one 8 s try and no retries. Positions with nothing left in them are dropped. V1 amounts sit under state.
export type Position = { vault: { name: string; address: string; chainId: number; chain: string; asset: { symbol: string; decimals: number }; kind: 'v1' | 'v2' }; assets: string; usd: number | null };
export async function positions(wallet: string, chains: number[]): Promise<Position[]> {
  const v = 'vault{ name address chain{id network} asset{symbol decimals} }';
  const d = await gql(`query($a:String!){ ${chains.map(c => `c${c}:userByAddress(address:$a, chainId:${c}){ vaultV2Positions{ assets assetsUsd ${v} } vaultPositions{ state{ assets assetsUsd } ${v} } }`).join(' ')} }`, { a: wallet }, true);
  return Object.values(d).flatMap((u: any) => [...(u?.vaultV2Positions ?? []).map((p: any) => ({ ...p, kind: 'v2' })), ...(u?.vaultPositions ?? []).map((p: any) => ({ ...p.state, vault: p.vault, kind: 'v1' }))])
    .filter((p: any) => Number(p.assets) > 0).map((p: any) => ({
    vault: { name: p.vault.name, address: p.vault.address, chainId: p.vault.chain.id, chain: p.vault.chain.network, asset: p.vault.asset, kind: p.kind }, assets: String(p.assets), usd: p.assetsUsd ?? null }));
}
