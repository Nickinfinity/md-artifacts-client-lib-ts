import * as assert from 'node:assert';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import type { EngineClient } from '../../src/core/engine/engine-client.js';
import type { EngineMethod, EngineParams } from '../../src/core/engine/ops.js';
import { TracingEngineClient } from '../../src/core/engine/tracing-engine-client.js';
import { FakeClock } from '../support/fake-clock.js';
import { MemoryLog } from '../support/memory-log.js';

/**
 * An inner client that settles only when the test says so.
 *
 * Pattern: Proxy (test double)
 *
 * @example
 * const inner = new HeldClient();
 */
class HeldClient implements EngineClient {
	readonly calls: [string, unknown][] = [];
	resolve: (reply: unknown) => void = () => {};
	reject: (error: unknown) => void = () => {};

	/** @inheritdoc */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		this.calls.push([method, params]);
		return new Promise((resolve, reject) => {
			this.resolve = resolve;
			this.reject = reject;
		});
	}
}

suite('TracingEngineClient', () => {
	let inner: HeldClient;
	let clock: FakeClock;
	let log: MemoryLog;
	let client: TracingEngineClient;
	const params = { path: 's3cret' };

	setup(() => {
		inner = new HeldClient();
		clock = new FakeClock();
		clock.time = 100;
		log = new MemoryLog();
		client = new TracingEngineClient(inner, clock, log);
	});

	test('passes method and params untouched and logs nothing before it settles', async () => {
		const call = client.request('artifact.read', params);
		await new Promise(setImmediate);
		assert.strictEqual(inner.calls.length, 1);
		assert.strictEqual(inner.calls[0][0], 'artifact.read');
		assert.strictEqual(inner.calls[0][1], params);
		assert.deepStrictEqual(params, { path: 's3cret' });
		assert.deepStrictEqual(log.lines, []);
		inner.resolve({});
		await call;
	});

	test('an answered request passes on the same reply and logs one line', async () => {
		const reply = { content: 's3cret' };
		const call = client.request('artifact.read', params);
		clock.time += 5;
		inner.resolve(reply);
		assert.strictEqual(await call, reply);
		assert.deepStrictEqual(log.lines, ['→ artifact.read (5 ms)']);
	});

	test('a rejected request passes on the same error and logs neither code nor param', async () => {
		const error = new EngineRequestError({ code: 'file.not_found', params: { path: 's3cret' } });
		const call = client.request('artifact.read', params);
		clock.time += 5;
		inner.reject(error);
		await assert.rejects(call, (thrown: unknown) => thrown === error);
		assert.deepStrictEqual(log.lines, ['→ artifact.read (5 ms)']);
	});
});
