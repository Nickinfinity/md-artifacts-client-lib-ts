import * as assert from 'node:assert';
import { DEFAULT_RETRY_LIMITS, RetryPolicy } from '../../src/core/engine/retry-policy.js';

suite('RetryPolicy', () => {
	let now = 0;
	const clock = { now: () => now };
	/** Records one failure at each time and returns what `next()` says right after each. */
	const failAt = (policy: RetryPolicy, ...times: number[]) => times.map(t => {
		now = t;
		policy.recordFailure();
		return policy.next();
	});

	setup(() => { now = 0; });

	test('default limits are the supervisor numbers', () => {
		assert.deepStrictEqual(DEFAULT_RETRY_LIMITS, { backoffMs: [0, 1000, 5000], windowMs: 60_000 });
	});

	test('backs off 0, 1 s, 5 s, then stops', () => {
		assert.deepStrictEqual(failAt(new RetryPolicy(clock), 0, 1000, 2000, 3000), [0, 1000, 5000, 'stop']);
	});

	test('no failures, no wait', () => {
		assert.strictEqual(new RetryPolicy(clock).next(), 0);
	});

	test('a failure as old as the window no longer counts', () => {
		const policy = new RetryPolicy(clock);
		failAt(policy, 0, 1000);
		now = 59_999;
		assert.strictEqual(policy.next(), 1000);
		now = 60_000;
		assert.strictEqual(policy.next(), 0); // only the second one left: first step
		now = 61_000;
		assert.strictEqual(policy.next(), 0);
	});

	test('the wait is computed when asked', () => {
		const policy = new RetryPolicy(clock);
		failAt(policy, 0, 1000, 2000);
		now = 602_000;
		assert.strictEqual(policy.next(), 0);
	});

	test('reset() forgets the failures', () => {
		const policy = new RetryPolicy(clock);
		failAt(policy, 0, 1000, 2000, 3000);
		policy.reset();
		assert.strictEqual(policy.next(), 0);
	});

	test('next() changes nothing', () => {
		const policy = new RetryPolicy(clock);
		failAt(policy, 0, 1000);
		assert.deepStrictEqual([policy.next(), policy.next()], [1000, 1000]);
	});

	test('limits are constructor values', () => {
		const policy = new RetryPolicy(clock, { backoffMs: [7], windowMs: 10 });
		assert.deepStrictEqual(failAt(policy, 0, 1), [7, 'stop']);
		now = 11;
		assert.strictEqual(policy.next(), 0);
	});
});
