import assert from 'node:assert';
import { afterWait, type Change } from './morpho.ts';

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
