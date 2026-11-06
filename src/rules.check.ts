import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { checkRules, judge, say } from './rules.ts';

const facts = JSON.parse(readFileSync(new URL('../data/tokens.json', import.meta.url), 'utf8'));
const BASE = 8453;
const cbBTC = { address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf' };
const AERO = { address: '0x3f5bF3EdAc59d650D8fDf9657a71F2f904A3a4Ee' };
const VVV = { address: '0xacfE6019Ed1A7Dc6f7B508C02d1b04ec88cC21bf' };
const JitoSOL = { address: '0x0000000000000000000000000000000000000001' }; // never added to the facts file

// What the model returned for each text in the live run, 2 Nov 2026.
const k3 = 'The vault aims to maximize depositors returns by lending USDC to markets collateralized by CB-issued wrappers. Allocations follow borrow demand with supply caps limiting exposure to any single market.';
const k3Raw = { rules: [{ kind: 'issuer', issuer: 'CB', quote: 'CB-issued wrappers' }] };
const clearstar = 'The vault provides USDC liquidity against assets that Coinbase issues or brings onchain on Base. The list may expand as Coinbase brings more assets to Base.';
const clearstarRaw = { rules: [{ kind: 'issuer', issuer: 'Coinbase', quote: 'assets that Coinbase issues or brings onchain on Base' }] };
const soft = 'Clearstar Core v2 vault allocates to bluechip assets on Katana which have high liquidity and conservative risk profiles.';

const k3Rules = checkRules(k3Raw, k3).rules;
assert.equal(k3Rules.length, 1);

// K3: AERO and VVV are outside, cbBTC is within.
const aero = judge(k3Rules, k3, AERO, BASE, facts);
assert.equal(aero.verdict, 'outside');
assert.equal(aero.clause, 'CB-issued wrappers');
assert.equal(judge(k3Rules, k3, VVV, BASE, facts).verdict, 'outside');
assert.equal(judge(k3Rules, k3, cbBTC, BASE, facts).verdict, 'within');

// No categorical term gives no_call, even for a known token.
assert.equal(judge(checkRules({ rules: [] }, soft).rules, soft, AERO, BASE, facts).verdict, 'no_call');

// An invented quote is dropped, and then there is nothing to call on.
const invented = checkRules({ rules: [{ kind: 'issuer', issuer: 'CB', quote: 'only CB-issued wrappers' }] }, k3);
assert.equal(invented.rules.length, 0);
assert.equal(invented.dropped[0].why, 'quote_not_in_text');
assert.equal(judge(invented.rules, k3, AERO, BASE, facts).verdict, 'no_call');

// An issuer the quote does not name is dropped too.
assert.equal(checkRules({ rules: [{ kind: 'issuer', issuer: 'Circle', quote: 'CB-issued wrappers' }] }, k3).rules.length, 0);

// An unknown token gives no_call, and so does a lookalike symbol at another address.
assert.equal(judge(k3Rules, k3, JitoSOL, BASE, facts).verdict, 'no_call');
assert.equal(judge(k3Rules, k3, { address: '0x0000000000000000000000000000000000000002' }, BASE, facts).verdict, 'no_call');

// Clearstar cbAssets has arguable wording: JitoSOL must not come out outside.
const cs = judge(checkRules(clearstarRaw, clearstar).rules, clearstar, JitoSOL, BASE, facts);
assert.equal(cs.verdict, 'no_call');

// Asset-class terms are never decided without facts.
const cls = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'stablecoins', quote: 'CB-issued wrappers' }] }, k3).rules;
assert.equal(judge(cls, k3, AERO, BASE, facts).verdict, 'no_call');

// With CoinGecko categories (as returned on 5 Nov 2026), a mapped class decides; a wrapper CoinGecko doesn't label as BTC is never outside.
const btc = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'CB-issued wrappers' }] }, k3).rules;
assert.equal(judge(btc, k3, cbBTC, BASE, facts, ['Crypto-Backed Tokens', 'Tokenized BTC', 'Wrapped-Tokens']).verdict, 'within');
assert.equal(judge(btc, k3, AERO, BASE, facts, ['Decentralized Exchange (DEX)', 'Decentralized Finance (DeFi)', 'Base Ecosystem']).verdict, 'outside');
assert.equal(judge(btc, k3, JitoSOL, BASE, facts, ['Crypto-Backed Tokens', 'Wrapped-Tokens', 'Ethereum Ecosystem']).verdict, 'no_call');
assert.equal(judge(btc, k3, AERO, BASE, facts, null).verdict, 'no_call');

// A soft word joined to a term by "and" or "or" means the text allows more than the term: never outside (Steakhouse Prime, 5 Nov 2026).
const prime = 'Steakhouse Prime Instant vault aims to optimize yields by lending USDC against blue chip crypto and real world asset RWA collateral markets depending on market conditions.';
const rwa = (quote: string, text: string) => checkRules({ rules: [{ kind: 'asset_class', asset_class: 'real world asset RWA', quote }] }, text).rules;
const primeCall = judge(rwa('RWA', prime), prime, cbBTC, BASE, facts);
assert.equal(primeCall.verdict, 'no_call');
assert.match(primeCall.reason, /soft words/);
// A soft word that only describes the term, or something else, does not stop a call (Gauntlet USDC RWA, Sentora).
const gauntlet = 'The Gauntlet USDC RWA is designed to optimize risk-adjusted returns by lending USDC to Real World Asset collateral markets including private credit and tokenized equities ensuring robust risk.';
const gauntletRules = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Real World Asset', quote: 'Real World Asset' },
  { kind: 'asset_class', asset_class: 'private credit', quote: 'private credit' }, { kind: 'asset_class', asset_class: 'tokenized equities', quote: 'tokenized equities' }] }, gauntlet).rules;
const gauntletCall = judge(gauntletRules, gauntlet, cbBTC, 1, facts);
assert.deepEqual([gauntletCall.verdict, gauntletCall.clause], ['outside', 'Real World Asset']);
// Terms given only as examples, after "including", never give outside (the 6 Nov reading of Gauntlet USDC RWA).
assert.match(judge(gauntletRules.slice(1), gauntlet, cbBTC, 1, facts).reason, /only as examples/);
const kpk = 'The vault provides exposure to low-risk USDC yield with a stricter mandate than KPK USDC Prime - including Tier A markets only.';
assert.equal(judge(checkRules({ rules: [{ kind: 'token_list', tokens: ['Tier A'], quote: 'Tier A markets only' }] }, kpk).rules, kpk, AERO, BASE, facts).verdict, 'outside');
// Categories alone never give outside a real-world-asset term: CoinGecko files reUSD, tokenized reinsurance, as a stablecoin.
const reUSD = { address: '0x5086bf358635B81D8C47C66d1C8b9E567Db70c72' };
assert.equal(judge(gauntletRules.slice(0, 1), gauntlet, reUSD, 1, facts, ['Stablecoins', 'Yield-Bearing Stablecoin', 'Ethereum Ecosystem']).verdict, 'no_call');
const sentora = 'Sentora Vault provides superior risk-adjusted returns by lending against top-tier Bitcoin wrappers with strong risk management.';
assert.equal(judge(checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'Bitcoin wrappers' }] }, sentora).rules, sentora, cbBTC, BASE, facts).verdict, 'within');

// A wrapper is within a token list that names what it holds (RockawayX Midas USDC Prime).
const midas = 'The RockawayX Midas USDC Prime vault is the instant-liquidity layer for Midas MSL product lending USDC against prime BTC and ETH collateral';
const midasRules = checkRules({ rules: [{ kind: 'token_list', tokens: ['BTC', 'ETH'], quote: 'BTC and ETH' }] }, midas).rules;
assert.equal(judge(midasRules, midas, cbBTC, BASE, facts).verdict, 'within');
assert.equal(judge(midasRules, midas, AERO, BASE, facts).verdict, 'outside');

// Wording: every statement says permission, never accuses.
for (const [c, sym] of [[aero, 'AERO'], [judge(k3Rules, k3, cbBTC, BASE, facts), 'cbBTC'], [cs, 'JitoSOL']] as const) {
  const s = say(c, sym);
  assert.match(s, /permission to lend, not an allocation/);
  assert.doesNotMatch(s, /breach|violation|violat|fraud/i);
}
assert.match(say(aero, 'AERO'), /outside the stated text/);

console.log('rules checks pass');
