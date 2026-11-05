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
const aero = judge(k3Rules, AERO, BASE, facts);
assert.equal(aero.verdict, 'outside');
assert.equal(aero.clause, 'CB-issued wrappers');
assert.equal(judge(k3Rules, VVV, BASE, facts).verdict, 'outside');
assert.equal(judge(k3Rules, cbBTC, BASE, facts).verdict, 'within');

// No categorical term gives no_call, even for a known token.
assert.equal(judge(checkRules({ rules: [] }, soft).rules, AERO, BASE, facts).verdict, 'no_call');

// An invented quote is dropped, and then there is nothing to call on.
const invented = checkRules({ rules: [{ kind: 'issuer', issuer: 'CB', quote: 'only CB-issued wrappers' }] }, k3);
assert.equal(invented.rules.length, 0);
assert.equal(invented.dropped[0].why, 'quote_not_in_text');
assert.equal(judge(invented.rules, AERO, BASE, facts).verdict, 'no_call');

// An issuer the quote does not name is dropped too.
assert.equal(checkRules({ rules: [{ kind: 'issuer', issuer: 'Circle', quote: 'CB-issued wrappers' }] }, k3).rules.length, 0);

// An unknown token gives no_call, and so does a lookalike symbol at another address.
assert.equal(judge(k3Rules, JitoSOL, BASE, facts).verdict, 'no_call');
assert.equal(judge(k3Rules, { address: '0x0000000000000000000000000000000000000002' }, BASE, facts).verdict, 'no_call');

// Clearstar cbAssets has arguable wording: JitoSOL must not come out outside.
const cs = judge(checkRules(clearstarRaw, clearstar).rules, JitoSOL, BASE, facts);
assert.equal(cs.verdict, 'no_call');

// Asset-class terms are never decided without facts.
const cls = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'stablecoins', quote: 'CB-issued wrappers' }] }, k3).rules;
assert.equal(judge(cls, AERO, BASE, facts).verdict, 'no_call');

// With CoinGecko categories (as returned on 5 Nov 2026), a mapped class decides; a wrapper CoinGecko doesn't label as BTC is never outside.
const btc = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'CB-issued wrappers' }] }, k3).rules;
assert.equal(judge(btc, cbBTC, BASE, facts, ['Crypto-Backed Tokens', 'Tokenized BTC', 'Wrapped-Tokens']).verdict, 'within');
assert.equal(judge(btc, AERO, BASE, facts, ['Decentralized Exchange (DEX)', 'Decentralized Finance (DeFi)', 'Base Ecosystem']).verdict, 'outside');
assert.equal(judge(btc, JitoSOL, BASE, facts, ['Crypto-Backed Tokens', 'Wrapped-Tokens', 'Ethereum Ecosystem']).verdict, 'no_call');
assert.equal(judge(btc, AERO, BASE, facts, null).verdict, 'no_call');

// Wording: every statement says permission, never accuses.
for (const [c, sym] of [[aero, 'AERO'], [judge(k3Rules, cbBTC, BASE, facts), 'cbBTC'], [cs, 'JitoSOL']] as const) {
  const s = say(c, sym);
  assert.match(s, /permission to lend, not an allocation/);
  assert.doesNotMatch(s, /breach|violation|violat|fraud/i);
}
assert.match(say(aero, 'AERO'), /outside the stated text/);

console.log('rules checks pass');
