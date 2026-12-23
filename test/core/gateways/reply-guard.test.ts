import * as assert from 'node:assert';
import { EngineRequestError } from '../../../src/core/contracts/request-error.js';
import { ReplyGuard } from '../../../src/core/gateways/reply-guard.js';
import type { EngineResult } from '../../../src/core/engine/ops.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import { Rejection } from '../../support/rejection.js';
suite('ReplyGuard', () => {
	const shapes = { 'types.list': (r: unknown): r is EngineResult<'types.list'> => Array.isArray(r) };
	test('passes the reply it knows, refuses another, passes an error on', async () => {
		const engine = new FakeEngineClient().on('types.list', []);
		const guard = new ReplyGuard(engine, shapes);
		assert.deepStrictEqual(await guard.request('types.list', {}), []);
		assert.deepStrictEqual(await Rejection.data(new ReplyGuard(new FakeEngineClient().on('types.list', { s3cret: 1 }), shapes).request('types.list', {})), { code: 'client.protocol', params: {} });
		const error = new EngineRequestError({ code: 'x', params: {} });
		await assert.rejects(new ReplyGuard(new FakeEngineClient().on('types.list', error), shapes).request('types.list', {}), e => e === error);
	});
});
