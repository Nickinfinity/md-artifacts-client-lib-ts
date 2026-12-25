import * as assert from 'node:assert';
import { SystemClock } from '../../src/core/engine/system-clock.js';

suite('SystemClock', () => {
	test('sleep waits as long as asked', async () => {
		const clock = new SystemClock();
		const started = clock.now();
		await clock.sleep(20);
		// 19: a timer may fire up to a millisecond early against `Date.now`.
		assert.ok(clock.now() - started >= 19);
	});
});
