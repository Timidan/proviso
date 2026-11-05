export type Vault = { name: string; address: string; chainId: number; chain: string; curator: string; asset: { symbol: string; decimals: number }; text: string };
export type Change = { tx: string; validAt: number; token: { symbol: string; address: string }; capId: string; functions: string[]; caps: Record<string, string> };
export type Cap = { absolute: string; relative: string; allocation: string; kind?: string; token?: { symbol: string; address: string } };
export type AfterWait = 'waiting' | 'can_take_effect' | 'took_effect' | 'withdrawn';

async function gql(query: string, variables: object = {}): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const response = await fetch('https://api.morpho.org/graphql', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(60_000) });
      const body = await response.json() as any;
      if (!response.ok || body.errors) throw new Error(`Morpho ${response.status} ${JSON.stringify(body.errors ?? '').slice(0, 200)}`);
      return body.data;
    } catch (e) {
      if (i >= 3) throw e;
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

// One vault, any size, for a live check. Null when Morpho has no V2 vault at that address.
export async function vault(address: string, chainId: number): Promise<Vault | null> {
  const d = await gql(`query($a:String!,$c:Int!){ vaultV2ByAddress(address:$a, chainId:$c){ name address chain{id network} asset{symbol decimals}
    metadata{description} curators{items{name}} } }`, { a: address, c: chainId }).catch(e => { if (/NOT_FOUND|No results/i.test(String(e))) return { vaultV2ByAddress: null }; throw e; });
  const x = d.vaultV2ByAddress;
  return x && { name: x.name, address: x.address, chainId: x.chain.id, chain: x.chain.network, curator: x.curators.items.map((c: any) => c.name).join(', '),
    asset: { symbol: x.asset.symbol, decimals: x.asset.decimals }, text: x.metadata?.description ?? '' };
}

// Every pending collateral cap increase, whether or not its wait has ended, and the vault's caps now by cap id.
// Relative and absolute caps from one tx on one token are one change.
export async function queued(v: { address: string; chainId: number }): Promise<{ changes: Change[]; caps: Map<string, Cap> }> {
  const d = await gql(`query($a:String!,$c:Int!){ vaultV2ByAddress(address:$a, chainId:$c){ caps{ items{ id type absoluteCap relativeCap allocation data{ __typename
      ... on MarketV1CapData{ market{ collateralAsset{ symbol address } } }
      ... on CollateralCapData{ collateralToken{ symbol address } } } } }
    pendingConfigs{ items{ validAt functionName txHash decodedData{ __typename
    ... on VaultV2IncreaseCapPendingData{ cap config{ id data{ __typename
      ... on MarketV1CapData{ market{ collateralAsset{ symbol address } } }
      ... on CollateralCapData{ collateralToken{ symbol address } } } } } } } } } }`, { a: v.address, c: v.chainId });
  const caps = new Map<string, Cap>();
  for (const c of d.vaultV2ByAddress?.caps.items ?? []) {
    const t = c.data?.collateralToken ?? c.data?.market?.collateralAsset;
    caps.set(c.id, { absolute: String(c.absoluteCap), relative: String(c.relativeCap), allocation: String(c.allocation), kind: c.type,
      token: t?.address ? { symbol: t.symbol, address: t.address } : undefined });
  }
  const changes = new Map<string, Change>();
  for (const p of d.vaultV2ByAddress?.pendingConfigs.items ?? []) {
    const data = p.decodedData?.config?.data;
    const token = data?.collateralToken ?? data?.market?.collateralAsset;
    if (!token?.address) continue;
    const validAt = Number(p.validAt);
    const key = `${p.txHash}|${token.address.toLowerCase()}`;
    const c = changes.get(key) ?? { tx: p.txHash, validAt, token: { symbol: token.symbol, address: token.address }, capId: p.decodedData.config.id, functions: [], caps: {} };
    c.validAt = Math.min(c.validAt, validAt);
    c.functions.push(p.functionName);
    c.caps[p.functionName] = String(p.decodedData.cap);
    changes.set(key, c);
  }
  return { changes: [...changes.values()], caps };
}

// What happened to a recorded change. Still pending: waiting or can take effect. Gone: took effect if the cap now
// holds the queued value (the absolute cap when one was queued), otherwise withdrawn.
export function afterWait(pending: Change | undefined, cap: Cap | undefined, queuedCaps: Record<string, string>, now: number): AfterWait {
  if (pending) return pending.validAt > now ? 'waiting' : 'can_take_effect';
  const abs = queuedCaps.IncreaseAbsoluteCap;
  return cap && (abs !== undefined ? cap.absolute === abs : cap.relative === queuedCaps.IncreaseRelativeCap) ? 'took_effect' : 'withdrawn';
}
