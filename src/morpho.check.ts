import assert from 'node:assert';
import { afterWait, queueV1, queueV2, aboveDust, type Change } from './morpho.ts';
const L = (items: unknown[]) => ({ items, pageInfo: { countTotal: items.length } });

// K3's AERO change as queued on 2 Nov 2026: absolute 5,000,000 USDC and relative 100%, valid from 5 Nov 13:38:57 UTC.
const validAt = 1793885937;
const queuedCaps = { IncreaseAbsoluteCap: '5000000000000', IncreaseRelativeCap: '1000000000000000000' };
const pending = { validAt } as Change;

assert.equal(afterWait(pending, undefined, queuedCaps, validAt - 60), 'waiting');
assert.equal(afterWait(pending, undefined, queuedCaps, validAt), 'can_take_effect');
assert.equal(afterWait(undefined, { absolute: '5000000000000', relative: '1000000000000000000', allocation: '0' }, queuedCaps, validAt), 'took_effect');
assert.equal(afterWait(undefined, undefined, queuedCaps, validAt), 'withdrawn');
assert.equal(afterWait(undefined, { absolute: '0', relative: '0', allocation: '0' }, queuedCaps, validAt), 'withdrawn');
console.log('after-the-wait checks pass');

// A V1 reply trimmed from Steakhouse USDC (Base) and Yield Clearstar USDC (Base), 10 Nov 2026: two cbETH markets, the idle market, a pending reUSD cap.
const cbETH = { symbol: 'cbETH', address: '0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22' };
const v1 = queueV1({ state: { timelock: 604800, allocation: [
  { supplyAssets: 2863042967058, supplyCap: 200000000000000, market: { marketId: '0x0ca1', collateralAsset: cbETH } },
  { supplyAssets: 8889833041, supplyCap: 50000000000000, market: { marketId: '0x1c21', collateralAsset: cbETH } },
  { supplyAssets: 0, supplyCap: '1000000000000000000', market: { marketId: '0x38c8', collateralAsset: null } }],
  pendingConfigs: L([{ validAt: 1785405435, functionName: 'SetCap', txHash: '0x008b', decodedData: { supplyCap: 5000000000000,
    market: { marketId: '0x1831', collateralAsset: { symbol: 'reUSD', address: '0x7D214438D0F27AfCcC23B3d1e1a53906aCE5CFEa' } } } },
    { validAt: 1793000000, functionName: 'SetGuardian', txHash: '0x00aa', decodedData: {} }]) } });
assert.deepEqual(v1.caps.get('collateral:0x2ae3f1ec7f1f5012cfeab0185bfc7aa3cf0dec22'),
  { absolute: '250000000000000', relative: '1000000000000000000', allocation: '2871932800099', kind: 'Collateral', token: cbETH });
assert.equal(v1.caps.size, 3); // two cbETH markets and their collateral; the idle market is skipped
assert.deepEqual(v1.changes.map(c => [c.token.symbol, c.capId, c.caps.IncreaseAbsoluteCap]), [['reUSD', '0x1831', '5000000000000']]);
assert.equal(v1.wait, 604800);
assert.throws(() => queueV1(null), /no data/);
// A state with no allocation list is missing data, not a vault that lends against nothing.
assert.throws(() => queueV1({ state: { timelock: 259200 } }), /no data/);
// An allocation Morpho gives no market for is unread money, not the idle market. Nor is a market that doesn't say what its collateral is.
assert.throws(() => queueV1({ state: { timelock: 1, allocation: [{ supplyAssets: 100000000000, supplyCap: 1, market: { marketId: '0x1' } }], pendingConfigs: L([]) } }), /no market/);
assert.throws(() => queueV1({ state: { timelock: 1, allocation: [{ supplyAssets: 100000000000, supplyCap: 1, market: null }], pendingConfigs: L([]) } }), /no market/);
console.log('V1 mapping checks pass');

// V2: if raising the absolute cap needs no wait, the wait is none, whatever the relative cap's wait.
const v2 = { totalAssets: '1000', adapters: L([]), caps: L([]), pendingConfigs: L([]),
  timelocks: [{ functionName: 'increaseAbsoluteCap', duration: 0 }, { functionName: 'increaseRelativeCap', duration: 259200 }] };
assert.equal(queueV2(v2).wait, 0);
// No timelocks or adapters, or money lent against a collateral cap with no token, is missing data.
assert.throws(() => queueV2({ ...v2, timelocks: undefined }), /no data/);
assert.throws(() => queueV2({ ...v2, caps: L([{ id: '0x1', type: 'Collateral', absoluteCap: 1, relativeCap: 1, allocation: 5, data: null }]) }), /no token/);
// So is a list Morpho cut short and a queued cap increase it could not decode. A cap in effect with nothing lent and no token is counted.
assert.equal(queueV2({ ...v2, caps: L([{ id: '0x1', type: 'Collateral', absoluteCap: 1, relativeCap: 1, allocation: 0, data: null }]) }).unnamed, 1);
assert.throws(() => queueV2({ ...v2, caps: { items: [], pageInfo: { countTotal: 3 } } }), /only part/);
// Nor is a cap of an unknown kind with money on it, or a queued increase whose data is of a kind this code does not know.
assert.throws(() => queueV2({ ...v2, caps: L([{ id: '0x1', absoluteCap: 1, relativeCap: 1, allocation: 5, data: { collateralToken: cbETH } }]) }), /does not read/);
assert.throws(() => queueV2({ ...v2, pendingConfigs: L([{ functionName: 'IncreaseAbsoluteCap', txHash: '0x1', validAt: 1, decodedData: { cap: 5, config: { id: '0x2', data: { __typename: 'SomethingNew' } } } }]) }), /could not decode/);
// A market cap with money on it whose market doesn't say what its collateral is: missing data, not the idle market.
assert.throws(() => queueV2({ ...v2, caps: L([{ id: '0x1', type: 'MarketV1', absoluteCap: 1, relativeCap: 1, allocation: 5, data: { market: {} } }]) }), /no market/);
assert.throws(() => queueV2({ ...v2, pendingConfigs: L([{ functionName: 'IncreaseAbsoluteCap', txHash: '0x1', validAt: 1, decodedData: null }]) }), /could not decode/);
// Dust is relative to the vault: 0.9 WETH in a 1,000 WETH vault is lent, 1 wei is not, and with no total nothing is dust.
assert.equal(aboveDust('900000000000000000', '1000000000000000000000'), true);
assert.equal(aboveDust('1', '1000000000000000000000'), false);
assert.equal(aboveDust('1', null), true);
console.log('V2 mapping checks pass');
