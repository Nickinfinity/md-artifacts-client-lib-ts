import * as assert from 'node:assert';
import type { EngineRequestError } from '../../src/core/contracts/request-error.js';
import { NdjsonSession } from '../../src/core/engine/ndjson-session.js';
import type { EngineMethod } from '../../src/core/engine/ops.js';
import { FakeEngineProcess } from '../../src/testing/fake-engine-process.js';
import { EngineFixtures } from '../support/engine-fixtures.js';
import { MemoryLog } from '../support/memory-log.js';

const fixtures = new EngineFixtures();
const cases = fixtures.opCases();

suite('engine op cases through NdjsonSession', () => {
	test('case count is pinned', () => assert.strictEqual(cases.length, 476));
	for (const c of cases) {
		test(`${c.method}/${c.name}`, async () => {
			const fake = new FakeEngineProcess(fixtures.initializeReply());
			const session = new NdjsonSession(fake, new MemoryLog(), 5000);
			await session.initialize(fixtures.initializeReply().protocol);
			fake.on(c.method, () => c.expectError === undefined
				? { result: c.expect }
				: { error: { code: c.expectError, params: c.expectErrorParams ?? {} } });
			// the one sanctioned cast: fixtures are untyped data
			const call = session.request(c.method as EngineMethod, c.params as never);
			if (c.expectError === undefined) {
				assert.deepStrictEqual(await call, c.expect);
			} else {
				const error = await call.then(() => undefined, (x: EngineRequestError) => x);
				assert.strictEqual(error?.data.code, c.expectError);
				if (c.expectErrorParams) { assert.deepStrictEqual(error?.data.params, c.expectErrorParams); }
			}
			assert.deepStrictEqual(fake.received.at(-1)?.params, c.params);
			session.close();
		});
	}
});
