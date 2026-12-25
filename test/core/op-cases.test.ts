import * as assert from 'node:assert';
import type { EngineRequestError } from '../../src/core/contracts/request-error.js';
import { NdjsonSession } from '../../src/core/engine/ndjson-session.js';
import type { EngineMethod } from '../../src/core/engine/ops.js';
import { FakeEngineProcess } from '../../src/testing/fake-engine-process.js';
import { EngineFixtures } from '../support/engine-fixtures.js';
import { MemoryLog } from '../support/memory-log.js';

const fixtures = new EngineFixtures();
/** One of each kind of reply. The gateway tests play the recorded cases of their own ops. */
const KINDS: Readonly<Record<string, string>> = {
	'a result, not ASCII': 'artifact.create/w4_ok_unicode',
	'control characters': 'render.text/escape_c1_csi',
	'an error with params': 'artifact.create/w4_dir_not_nfc',
	'an error without params': 'artifact.read/not_found',
};

suite('recorded replies through NdjsonSession', () => {
	for (const [kind, id] of Object.entries(KINDS)) {
		test(`${kind}: ${id}`, async () => {
			const c = fixtures.opCases().find(({ method, name }) => `${method}/${name}` === id);
			assert.ok(c);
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
