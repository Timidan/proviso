import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { checkRules, combineReads, readTerms, judge, say, type Rule } from './rules.ts';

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
const stable = 'The vault lends EURC against stablecoins.';
const cls = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'stablecoins', quote: 'stablecoins' }] }, stable).rules;
assert.equal(cls.length, 1);
assert.equal(judge(cls, stable, JitoSOL, BASE, facts).verdict, 'no_call');
// A class the quote does not back is dropped, and one stored before that check never decides.
const rwaText = 'The vault lends USDC against real-world assets.', unbacked = { kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'real-world assets' } as const;
assert.equal(checkRules({ rules: [unbacked] }, rwaText).dropped[0].why, 'class_not_in_quote');
assert.equal(judge([unbacked], rwaText, cbBTC, BASE, facts).verdict, 'no_call');

// With CoinGecko categories (as returned on 5 Nov 2026), a mapped class decides; a wrapper CoinGecko doesn't label as BTC is never outside.
const sentora = 'Sentora Vault provides superior risk-adjusted returns by lending against top-tier Bitcoin wrappers with strong risk management.';
const btc = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'Bitcoin wrappers' }] }, sentora).rules;
assert.equal(btc.length, 1);
assert.equal(judge(btc, sentora, cbBTC, BASE, facts, ['Crypto-Backed Tokens', 'Tokenized BTC', 'Wrapped-Tokens']).verdict, 'within');
// Categories give outside only when they place the token in another mapped class. A token CoinGecko files under no class stays no call.
assert.equal(judge(btc, sentora, JitoSOL, BASE, facts, ['Decentralized Exchange (DEX)', 'Decentralized Finance (DeFi)', 'Base Ecosystem']).verdict, 'no_call');
assert.equal(judge(btc, sentora, JitoSOL, BASE, facts, ['Tokenized Gold', 'Real World Assets (RWA)']).verdict, 'outside');
assert.equal(judge(btc, sentora, JitoSOL, BASE, facts, ['Crypto-Backed Tokens', 'Wrapped-Tokens', 'Ethereum Ecosystem']).verdict, 'no_call');
assert.equal(judge(btc, sentora, JitoSOL, BASE, facts, null).verdict, 'no_call');
// Plain WETH, a dollar stablecoin and a wrapper on another chain, by their facts (10 Nov 2026): outside, outside, within.
assert.equal(judge(btc, sentora, { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' }, 1, facts, ['Crypto-Backed Tokens', 'Wrapped-Tokens'], { id: 'weth', symbol: 'weth' }).verdict, 'outside');
assert.equal(judge(btc, sentora, { address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' }, BASE, facts).verdict, 'outside');
assert.equal(judge(btc, sentora, { address: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f' }, 42161, facts).verdict, 'within');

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
// "Tier A" names no token in the facts file, so it can't put one outside; "only" still overrides "including" for a list of real tokens.
assert.equal(judge(checkRules({ rules: [{ kind: 'token_list', tokens: ['Tier A'], quote: 'Tier A markets only' }] }, kpk).rules, kpk, AERO, BASE, facts).verdict, 'no_call');
const kpkBtc = kpk.replace('Tier A', 'cbBTC');
assert.equal(judge(checkRules({ rules: [{ kind: 'token_list', tokens: ['cbBTC'], quote: 'cbBTC markets only' }] }, kpkBtc).rules, kpkBtc, AERO, BASE, facts).verdict, 'outside');
// An example word inside the quote, before its term, makes it an example too.
const incl = 'The vault lends USDC against collateral including Bitcoin wrappers.';
assert.equal(judge([{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'including Bitcoin wrappers' }], incl, AERO, BASE, facts, ['Decentralized Exchange (DEX)']).verdict, 'no_call');
// Categories alone never give outside a real-world-asset term: CoinGecko files reUSD, tokenized reinsurance, as a stablecoin.
// (An address the facts don't know, with reUSD's categories. reUSD itself is in the facts since 11 Nov, as tokenized reinsurance.)
const reUSD = { address: '0x00000000000000000000000000000000000000aa' };
assert.equal(judge(gauntletRules.slice(0, 1), gauntlet, reUSD, 1, facts, ['Stablecoins', 'Yield-Bearing Stablecoin', 'Ethereum Ecosystem']).verdict, 'no_call');
assert.equal(judge(gauntletRules.slice(0, 1), gauntlet, { address: '0x5086bf358635B81D8C47C66d1C8b9E567Db70c72' }, 1, facts).verdict, 'within');
// A Pendle principal token on reUSD is a claim on Re's token issued through Pendle: within "PT markets", never outside the Re ecosystem or a class.
const ptReUSD = { address: '0xecfafdc7741323a945a163ed068b5a3c43483957' };
const iss = (issuer: string, quote: string): Rule => ({ kind: 'issuer', issuer, quote });
assert.deepEqual([
  judge([{ kind: 'asset_class', asset_class: 'PT', quote: 'PT markets' }, iss('Pendle', 'Pendle ecosystem')], 'Allocates exclusively to selected PT markets within the Pendle ecosystem.', ptReUSD, 1, facts).verdict,
  judge([iss('re.xyz', 're.xyz ecosystem')], 'Allocates exclusively to assets related to the re.xyz ecosystem.', ptReUSD, 1, facts).verdict,
  judge(gauntletRules.slice(0, 1), gauntlet, ptReUSD, 1, facts).verdict,
  judge([iss('Coinbase', 'Coinbase-issued')], 'Only Coinbase-issued collateral.', ptReUSD, 1, facts).verdict], ['within', 'no_call', 'no_call', 'outside']);
assert.equal(judge(btc, sentora, cbBTC, BASE, facts).verdict, 'within');
// A sub-class never stands for the whole class: "only against private credit" does not take tokenized gold.
const credit = 'The vault lends USDC only against private credit.';
assert.equal(judge([{ kind: 'asset_class', asset_class: 'private credit', quote: 'private credit' }], credit, JitoSOL, BASE, facts, ['Tokenized Gold']).verdict, 'no_call');

// A wrapper is within a token list that names what it holds (RockawayX Midas USDC Prime).
const midas = 'The RockawayX Midas USDC Prime vault is the instant-liquidity layer for Midas MSL product lending USDC against prime BTC and ETH collateral';
const midasRules = checkRules({ rules: [{ kind: 'token_list', tokens: ['BTC', 'ETH'], quote: 'BTC and ETH' }] }, midas).rules;
assert.equal(judge(midasRules, midas, cbBTC, BASE, facts).verdict, 'within');
assert.equal(judge(midasRules, midas, AERO, BASE, facts).verdict, 'outside');
// An exclusion in the term's sentence: the term never gives within.
const exBtc = 'The vault lends USDC against BTC, excluding cbBTC.';
assert.match(judge([{ kind: 'token_list', tokens: ['BTC'], quote: 'BTC' }], exBtc, cbBTC, BASE, facts).reason, /excludes some collateral/);
// Terms of different kinds are not always alternatives: cbETH is Coinbase-issued but not a Bitcoin wrapper.
const both = 'Collateral must be Coinbase-issued and must be Bitcoin wrappers.';
const cbETH = { address: '0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22' };
assert.match(judge([{ kind: 'issuer', issuer: 'Coinbase', quote: 'Coinbase-issued' }, { kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'Bitcoin wrappers' }],
  both, cbETH, BASE, facts).reason, /meets one quoted term but not another/);

// A bought CoinGecko record (10 Nov 2026) puts a token within a list naming its symbol, or an issuer whose name is its homepage's domain.
const PRIME = { address: '0x19ebb35279a16207ec4ba82799cc64715065f7f6' }, primeCoin = { id: 'hastra-prime', symbol: 'prime', homepage: 'https://hastra.io/' };
const sentoraPrime = 'Sentora PRIME Main allows users to earn risk-adjusted returns by lending against PRIME';
const primeList = [{ kind: 'token_list', tokens: ['PRIME'], quote: 'lending against PRIME' }] as const;
assert.equal(judge([...primeList], sentoraPrime, PRIME, 1, facts, [], primeCoin).verdict, 'within');
// Since 11 Nov the facts know PRIME by its address, so it needs no record. A token at an address they don't know still does.
assert.equal(judge([...primeList], sentoraPrime, PRIME, 1, facts).verdict, 'within');
assert.equal(judge([...primeList], sentoraPrime, { address: '0x00000000000000000000000000000000000000bb' }, 1, facts).verdict, 'no_call'); // a symbol with no record
const reText = 'Re Ecosystem Vault exclusively allocates to assets related to the re.xyz ecosystem.';
const reTerm = [{ kind: 'issuer', issuer: 're.xyz', quote: 'assets related to the re.xyz ecosystem' }] as const;
assert.equal(judge([...reTerm], reText, reUSD, 1, facts, [], { id: 're-protocol-reusd', symbol: 'reusd', homepage: 'https://re.xyz' }).verdict, 'within');
// A record that doesn't name the issuer never puts a token outside (JitoSOL in Clearstar cbAssets).
assert.equal(judge(checkRules(clearstarRaw, clearstar).rules, clearstar, JitoSOL, BASE, facts, ['Liquid Staking Tokens'],
  { id: 'jito-staked-sol', symbol: 'jitosol', homepage: 'https://www.jito.network/' }).verdict, 'no_call');
// Facts by coin id: wstETH at any address its record names wrapped-steth is staked ETH. Categories alone never decide "staked ETH".
const stakedEth = 'The vault lends against staked ETH.', staked = [{ kind: 'asset_class', asset_class: 'staked ETH', quote: 'staked ETH' }] as const;
assert.equal(judge([...staked], stakedEth, JitoSOL, 1, facts, ['Liquid Staking Tokens'], { id: 'wrapped-steth', symbol: 'wsteth' }).verdict, 'within');
assert.equal(judge([...staked], stakedEth, JitoSOL, 1, facts, ['Stablecoins', 'Synthetic Dollar'], { id: 'ethena-usde', symbol: 'usde' }).verdict, 'no_call');

// Wording: every statement says permission, never accuses.
for (const [c, sym] of [[aero, 'AERO'], [judge(k3Rules, k3, cbBTC, BASE, facts), 'cbBTC'], [cs, 'JitoSOL']] as const) {
  const s = say(c, sym);
  assert.match(s, /permission to lend, not an allocation/);
  assert.doesNotMatch(s, /breach|violation|violat|fraud/i);
}
assert.match(say(aero, 'AERO'), /outside the stated text/);

// A range is not a limit (Sentora RLUSD Main and Paypal USD Main, 10 Nov 2026): plain WETH is none of the three classes, but the text
// says "from ... to ...", so it is no call, while cbBTC is still within.
const range = 'Sentora Vault provides superior risk-adjusted returns by lending against top-tier collaterals from Bitcoin wrappers to staked ETH and yield-bearing stablecoin derivatives with strong risk management.';
const rangeRules = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'Bitcoin wrappers' }, { kind: 'asset_class', asset_class: 'staked ETH', quote: 'staked ETH' },
  { kind: 'asset_class', asset_class: 'yield-bearing stablecoin derivatives', quote: 'yield-bearing stablecoin derivatives' }] }, range).rules;
assert.match(judge(rangeRules, range, { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' }, 1, facts).reason, /only as examples/);
assert.equal(judge(rangeRules, range, cbBTC, 1, facts).verdict, 'within');

// A hit on one kind and a term of another kind Proviso can't test: "Coinbase-issued private credit" doesn't take cbBTC.
const cbCredit = 'The vault lends USDC only against Coinbase-issued private credit.';
assert.match(judge([{ kind: 'issuer', issuer: 'Coinbase', quote: 'Coinbase-issued' }, { kind: 'asset_class', asset_class: 'private credit', quote: 'private credit' }],
  cbCredit, cbBTC, BASE, facts).reason, /another of a different kind cannot be tested/);
// The facts' issuer decides before a bought record's homepage: kBTC's record with a Coinbase homepage is still Kraken's.
assert.equal(judge([{ kind: 'issuer', issuer: 'Coinbase', quote: 'Coinbase-issued' }], 'Collateral must be Coinbase-issued.', JitoSOL, BASE, facts, [],
  { id: 'kraken-wrapped-btc', symbol: 'kbtc', homepage: 'https://www.coinbase.com/' }).verdict, 'outside');
// "starting with" says where the set begins (Sentora x Spark RLUSD, 10 Nov 2026): USDC is no call, not outside; cbBTC is still within.
const spark = 'This RLUSD vault is curated by Sentora and co-governed with Sky. It lends against a collateral set reviewed by Sky governance starting with Bitcoin wrappers and applies Sentora risk management.';
const sparkRules = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'Bitcoin wrappers' }] }, spark).rules;
assert.match(judge(sparkRules, spark, { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' }, 1, facts).reason, /only as examples/);
// "Do not accept" is an exclusion: BTC never takes cbBTC within.
const notCb = 'The vault lends USDC against BTC and does not accept cbBTC.';
assert.match(judge([{ kind: 'token_list', tokens: ['BTC'], quote: 'BTC' }], notCb, cbBTC, BASE, facts).reason, /excludes some collateral/);
// weETH is ETH that is staked and also restaked. Since 11 Nov 2026 it counts as staked ETH; a list naming plain ETH still can't place it.
const weETH = { address: '0x04C0599Ae5A44757c0af6F9eC3b93da8976c150A' };
assert.equal(judge([...staked], stakedEth, weETH, BASE, facts).verdict, 'within');
assert.equal(judge([...midasRules], midas, weETH, BASE, facts).verdict, 'no_call');
// 11 Nov 2026. Staked is not wrapped: cbETH is no call against "BTC, ETH and their wrappers".
const wrappers = 'I only lend against BTC, ETH and their wrappers.';
assert.equal(judge([{ kind: 'token_list', tokens: ['BTC', 'ETH'], quote: 'BTC, ETH' }], wrappers, cbETH, BASE, facts).verdict, 'no_call');
// LBTC is staked Bitcoin: whether it is a Bitcoin wrapper is left open.
assert.equal(judge(btc, sentora, { address: '0xecAc9C5F704e954931349Da37F60E39f515c11c1' }, BASE, facts).verdict, 'no_call');
// AERO and VVV are protocol tokens, outside any class rule; PAXG is tokenized gold, within "real-world assets".
const flagship = 'Only Bitcoin wrappers and staked ETH.', flagshipRules = [{ kind: 'asset_class', asset_class: 'Bitcoin wrappers', quote: 'Bitcoin wrappers' }, { kind: 'asset_class', asset_class: 'staked ETH', quote: 'staked ETH' }] as Rule[];
assert.deepEqual([AERO, VVV].map(t => judge(flagshipRules, flagship, t, BASE, facts).verdict), ['outside', 'outside']);
assert.equal(judge([{ kind: 'asset_class', asset_class: 'real-world assets', quote: 'real-world assets' }], 'Only real-world assets.', JitoSOL, 1, facts, [], { id: 'pax-gold', symbol: 'paxg' }).verdict, 'within');
// An exclusion anywhere in the text: "Only BTC. Do not accept cbBTC." never passes cbBTC.
assert.equal(judge([{ kind: 'token_list', tokens: ['BTC'], quote: 'Only BTC' }], 'Only BTC. Do not accept cbBTC.', cbBTC, BASE, facts).verdict, 'no_call');
// A known issuer needs its own site: a record whose homepage is coinbase.io doesn't make a token Coinbase's.
assert.equal(judge([{ kind: 'issuer', issuer: 'Coinbase', quote: 'Coinbase-issued' }], 'Collateral must be Coinbase-issued.', JitoSOL, BASE, facts, [],
  { id: 'x', symbol: 'x', homepage: 'https://coinbase.io/' }).verdict, 'no_call');

// Agreed reads (version 5): a term is kept when two reads give it, with the shortest quote; a third read breaks a tie.
const quotes = (rules: Rule[]) => rules.map(r => r.quote);
const read = (...rules: Rule[]) => checkRules({ rules }, gauntlet);
const rwaLong = { kind: 'asset_class', asset_class: 'Real World Asset', quote: 'Real World Asset collateral markets' } as Rule;
const rwaShort = { kind: 'asset_class', asset_class: 'real world asset', quote: 'Real World Asset' } as Rule;
const creditTerm = { kind: 'asset_class', asset_class: 'private credit', quote: 'private credit' } as Rule;
assert.deepEqual(quotes(combineReads([read(rwaLong), read(rwaShort)]).rules), ['Real World Asset']);
const tie = [read(rwaShort), read(rwaShort, creditTerm)];
assert.equal(combineReads(tie).dropped.at(-1)!.why, 'one_read_only');
assert.deepEqual(quotes(combineReads(tie).rules), ['Real World Asset']);
assert.deepEqual(quotes(combineReads([...tie, read(rwaLong, creditTerm)]).rules), ['Real World Asset', 'private credit']);
assert.deepEqual(quotes(combineReads([read(rwaShort), read(rwaLong), read(creditTerm)]).rules), ['Real World Asset']);
// The same through readTerms: two that agree make two reads, two that differ a third, and fewer than two usable reads store nothing.
const replies = (...raws: unknown[]) => { let i = 0; return async () => { const raw = raws[i++]; if (raw === 'fail') throw new Error('SERV 502'); return { raw, usage: { total_tokens: 10 } }; }; };
assert.deepEqual(await readTerms(gauntlet, replies({ rules: [rwaShort] }, { rules: [rwaLong] }, 'never')).then(r => [r.reads, quotes(r.agreed!.rules), r.agreed?.usage.total_tokens]), [2, ['Real World Asset'], 20]);
assert.deepEqual(await readTerms(gauntlet, replies({ rules: [rwaShort] }, { rules: [creditTerm] }, { rules: [creditTerm] })).then(r => [r.reads, quotes(r.agreed!.rules)]), [3, ['private credit']]);
assert.deepEqual(await readTerms(gauntlet, replies('fail', { rules: [rwaShort] }, null)), { agreed: null, reads: 3 });
// The Gauntlet sentence read with its class: cbBTC is outside the class, and the examples after "including" don't block it.
assert.equal(judge(combineReads([read(rwaShort, creditTerm), read(rwaShort, creditTerm)]).rules, gauntlet, cbBTC, 1, facts).verdict, 'outside');
// The class as version 5 read it on 11 Nov, with "collateral markets" on the end, is still the real-world-asset class.
const rwaMarkets = checkRules({ rules: [{ kind: 'asset_class', asset_class: 'Real World Asset collateral markets', quote: 'Real World Asset collateral markets including private credit and tokenized equities' }] }, gauntlet).rules;
assert.deepEqual([judge(rwaMarkets, gauntlet, cbBTC, 1, facts).verdict, judge(rwaMarkets, gauntlet, JitoSOL, 1, facts, [], { id: 'pax-gold', symbol: 'paxg' }).verdict], ['outside', 'within']);
// "like" marks an example, as "such as" does (YO Ecosystem Vault).
const yo = 'A USDC vault lending against YO Protocols yield-bearing vault tokens like yoUSD and yoUSD Edge.';
assert.match(judge([{ kind: 'token_list', tokens: ['yoUSD'], quote: 'yoUSD' }], yo, AERO, BASE, facts).reason, /only as examples/);
// 11 Nov 2026, after an outside audit of rules a caller might send. None of these may read as within.
const names = (quote: string, ...tokens: string[]): Rule => ({ kind: 'token_list', tokens, quote });
const klass = (quote: string): Rule => ({ kind: 'asset_class', asset_class: quote, quote });
// A token named in a ban is outside, and the ban says nothing of other tokens.
const ban = 'Only BTC; never accept cbBTC.';
assert.equal(judge([names('BTC', 'BTC'), names('cbBTC', 'cbBTC')], ban, { ...cbBTC, symbol: 'cbBTC' }, BASE, facts).verdict, 'outside');
assert.equal(judge([names('BTC', 'BTC')], ban, { ...cbBTC, symbol: 'cbBTC' }, BASE, facts).verdict, 'no_call');
// A quoted term that is not about collateral puts nothing outside in a vault's description (Ethena x Steakhouse USDC, 11 Nov 2026).
assert.equal(judge([{ kind: 'issuer', issuer: 'Coinbase', quote: 'Coinbase balance sheet allocation' }], 'Vault designed for Coinbase balance sheet allocation.', AERO, BASE, facts).verdict, 'no_call');
// A rule made only of bans lets in what it plainly does not name, and a token whose own symbol it names is outside at any address.
assert.equal(judge([names('AERO', 'AERO')], 'Never accept AERO.', cbBTC, BASE, facts).verdict, 'within');
assert.equal(judge([names('USDe', 'USDe')], 'Never accept USDe.', { ...JitoSOL, symbol: 'USDe' }, BASE, facts).verdict, 'outside');
// "X is disallowed" after the term is a ban too. "never" far from the term, or with "only" between, is not.
assert.equal(judge([names('BTC', 'BTC'), names('cbBTC', 'cbBTC')], 'Only BTC. cbBTC is disallowed.', { ...cbBTC, symbol: 'cbBTC' }, BASE, facts).verdict, 'outside');
assert.notEqual(judge([names('cbBTC', 'cbBTC')], 'We never compromise on safety and accept only cbBTC.', { ...cbBTC, symbol: 'cbBTC' }, BASE, facts).verdict, 'outside');
assert.notEqual(judge([names('AERO', 'AERO'), names('cbBTC', 'cbBTC')], 'Never accept AERO, only cbBTC.', { ...cbBTC, symbol: 'cbBTC' }, BASE, facts).verdict, 'outside');
// A term a later sentence says every token must meet: JitoSOL is a staking token, but not staked ETH.
const jito = { address: '0x97be14dd8f994a5364573bc035d85309e7cb34de' };
assert.equal(judge([klass('liquid staking and liquid restaking tokens'), klass('staked ETH')], 'Only liquid staking and liquid restaking tokens. They must be staked ETH.', jito, BASE, facts).verdict, 'no_call');
// A token the text names outside its terms is never outside ("except AERO is also permitted").
assert.equal(judge([{ kind: 'issuer', issuer: 'Coinbase', quote: 'Coinbase-issued collateral' }], 'Only Coinbase-issued collateral, except AERO is also permitted.', { ...AERO, symbol: 'AERO' }, BASE, facts).verdict, 'no_call');
// The same with the condition in one sentence.
assert.equal(judge([klass('liquid staking tokens'), klass('staked ETH')], 'Only liquid staking tokens, and they must be staked ETH.', jito, BASE, facts).verdict, 'no_call');
// A range is not a limit, and a class as wide as "crypto" is no limit at all.
assert.notEqual(judge([klass('Bitcoin wrappers'), klass('staked ETH')], 'Collateral ranges from Bitcoin wrappers to staked ETH.', AERO, BASE, facts).verdict, 'outside');
assert.equal(judge([klass('crypto'), klass('real-world assets')], 'Lending against the lowest risk crypto and real-world assets.', cbBTC, BASE, facts).reason, 'no categorical term in the text');
// A class must start and end at a word of its quote, and a reply with no rules list is not a reading of "no terms".
assert.equal(checkRules({ rules: [{ kind: 'asset_class', asset_class: 'staked ETH', quote: 'staked ETHPlus' }] }, 'Only staked ETHPlus.').rules.length, 0);
assert.equal(checkRules({ rules: [{ kind: 'asset_class', asset_class: 'RWA', quote: 'RWAs' }] }, 'Only RWAs.').rules.length, 1);
assert.equal(checkRules({ rules: [{ kind: 'asset_class', asset_class: 'staked ETH', quote: 'unstaked ETH' }] }, 'Only unstaked ETH.').rules.length, 0);
assert.equal((await readTerms('x', async () => ({ raw: { refusal: 'blocked' }, usage: {} }))).agreed, null);
// A bought record carrying a symbol the facts know at another address on the chain is not that token.
assert.equal(judge([names('cbBTC', 'cbBTC')], 'Only cbBTC.', JitoSOL, BASE, facts, [], { id: 'not-coinbase-bitcoin', symbol: 'cbbtc' }).verdict, 'no_call');
// Nor does a record's symbol override the coin id it came with, on this chain or another.
assert.notEqual(judge([names('cbBTC', 'cbBTC')], 'Only cbBTC.', JitoSOL, BASE, facts, [], { id: 'pax-gold', symbol: 'cbbtc' }).verdict, 'within');
assert.equal(judge([names('cbBTC', 'cbBTC')], 'Only cbBTC.', JitoSOL, 10, facts, [], { id: 'unknown-coin', symbol: 'cbbtc' }).verdict, 'no_call');
assert.equal(judge([names('cbBTC', 'cbBTC')], 'Only cbBTC.', JitoSOL, 10, facts, [], { id: 'coinbase-wrapped-btc', symbol: 'cbbtc' }).verdict, 'within');
// A second audit, 11 Nov 2026. A catch-all class leaves an issuer term binding. A ban clears only a token the facts know. A ban stays in
// its own clause. A range or a "must" is seen when a quote is the whole sentence. A homepage counts only on a listed domain.
const whole = (kind: 'asset_class' | 'token_list', name: string, quote: string): Rule => kind === 'asset_class' ? { kind, asset_class: name, quote } : { kind, tokens: [name], quote };
assert.equal(judge([klass('crypto assets'), iss('Coinbase', 'issued by Coinbase')], 'Only crypto assets issued by Coinbase.', AERO, BASE, facts).verdict, 'outside');
assert.equal(judge([names('ETH', 'ETH')], 'Never accept ETH.', { address: '0x00000000000000000000000000000000000000cc', symbol: 'WETH' }, BASE, facts).verdict, 'no_call');
assert.notEqual(judge([names('BTC', 'BTC'), names('cbBTC', 'cbBTC')], 'Only BTC. cbBTC is disallowed.', { address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', symbol: 'WBTC' }, 1, facts).verdict, 'outside');
assert.notEqual(judge([names('AERO', 'AERO'), names('cbBTC', 'cbBTC')], 'Never accept AERO, but accept cbBTC.', { ...cbBTC, symbol: 'cbBTC' }, BASE, facts).verdict, 'outside');
const rangeText = 'Collateral ranges from Bitcoin wrappers to staked ETH.';
assert.notEqual(judge([whole('asset_class', 'Bitcoin wrappers', rangeText), whole('asset_class', 'staked ETH', rangeText)], rangeText, VVV, BASE, facts).verdict, 'outside');
const bothText = 'Only liquid staking tokens, and they must be staked ETH.';
assert.equal(judge([whole('asset_class', 'liquid staking tokens', bothText), klass('staked ETH')], bothText, jito, BASE, facts).verdict, 'no_call');
assert.notEqual(judge([iss('GMX', 'GMX-issued tokens')], 'Only GMX-issued tokens.', JitoSOL, BASE, facts, [], { id: 'unknown-coin', symbol: 'xyz', homepage: 'https://gmx.example' }).verdict, 'within');
// sky.money USDS Flagship, 11 Nov 2026: a sentence that gives today's split of the money is not a limit, so WETH is not outside it.
const flagshipText = 'USDS Flagship vault accepts USDS deposits. It keeps 80 pct in the vault and allocates 20 pct to 3 markets exposed to cbBTC - wstETH - PT-sUSDS.';
const skySplitRules: Rule[] = [{ kind: 'token_list', tokens: ['cbBTC', 'wstETH', 'PT-sUSDS'], quote: 'cbBTC - wstETH - PT-sUSDS' }];
assert.deepEqual([judge(skySplitRules, flagshipText, { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', symbol: 'WETH' }, 1, facts).verdict,
  judge(skySplitRules, flagshipText, { address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', symbol: 'cbBTC' }, 1, facts).verdict], ['no_call', 'within']);
// The second pass: two agreeing answers settle it, a refusal is no answer, and the result is stored so the text is asked about once.
import { DatabaseSync } from 'node:sqlite';
import { confirmFor } from './rules.ts';
{
  const db = new DatabaseSync(':memory:'), plain = [klass('Bitcoin wrappers'), klass('staked ETH')];
  const answers = (...list: unknown[]) => { let i = 0; return async () => ({ raw: list[i++], usage: { total_tokens: 5 } }); };
  const safe = await confirmFor(db as any, 'Only Bitcoin wrappers and staked ETH.', 'h1', plain, true, answers({ safe: true }, null, { safe: true }) as any);
  assert.deepEqual([safe.confirmed?.safe, safe.reads], [true, 3]);
  assert.equal((await confirmFor(db as any, 'Only Bitcoin wrappers and staked ETH.', 'h1', plain, false)).confirmed?.safe, true);
  const must = 'Only liquid staking tokens, and they must be staked ETH.';
  const doubt = await confirmFor(db as any, must, 'h2', plain, true, answers({ safe: true }, { safe: false, words: 'they must be staked ETH' }, { safe: false, words: 'must' }, { safe: false, words: 'must be staked ETH' }) as any); // a one-word doubt is no answer
  assert.deepEqual([doubt.confirmed?.safe, doubt.confirmed?.words], [false, 'they must be staked ETH']);
  assert.equal((await confirmFor(db as any, 'x', 'h3', [], true, answers(null, { refusal: 'blocked' }, null, { safe: true }) as any)).confirmed, undefined);
}
console.log('rules checks pass');
