import * as assert from 'node:assert';
import { SessionVault } from '../../src/core/vault/session-vault.js';

suite('SessionVault', () => {
	test('starts without a vault, then holds the last one', () => {
		const session = new SessionVault();
		assert.strictEqual(session.path, undefined);
		session.select('/a');
		assert.strictEqual(session.path, '/a');
		session.select(undefined);
		assert.strictEqual(session.path, undefined);
	});
	test('tells after the change, and not for the same path again', () => {
		const session = new SessionVault();
		const seen: (string | undefined)[] = [];
		session.onChange(() => { seen.push(session.path); });
		session.select('/a');
		session.select('/a');
		session.select(undefined);
		assert.deepStrictEqual(seen, ['/a', undefined]);
	});
	test('the same function twice is one listener, and stop ends it for good', () => {
		const session = new SessionVault();
		let calls = 0;
		const listener = (): void => { calls++; };
		const stop = session.onChange(listener);
		session.onChange(listener);
		session.select('/a');
		assert.strictEqual(calls, 1);
		stop();
		stop();
		session.select('/b');
		assert.strictEqual(calls, 1);
	});
	test('a listener added during a change waits for the next one', () => {
		const session = new SessionVault();
		let late = 0;
		session.onChange(() => { session.onChange(() => { late++; }); });
		session.select('/a');
		assert.strictEqual(late, 0);
	});
	test('a listener stopped during a change is not called any more', () => {
		const session = new SessionVault();
		let calls = 0;
		session.onChange(() => { stop(); });
		const stop = session.onChange(() => { calls++; });
		session.select('/a');
		assert.strictEqual(calls, 0);
	});
});
