import * as assert from 'node:assert';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';

suite('EngineRequestError', () => {
	test('is an Error whose message is the code', () => {
		const error = new EngineRequestError({ code: 'file.conflict', params: { path: 'a.md' } });
		assert.ok(error instanceof Error);
		assert.deepStrictEqual([error.message, error.name, error.data.params], ['file.conflict', 'EngineRequestError', { path: 'a.md' }]);
	});

	test('client() builds an error of this client, without params by default', () => {
		assert.deepStrictEqual(EngineRequestError.client('client.closed').data, { code: 'client.closed', params: {} });
		assert.deepStrictEqual(EngineRequestError.client('client.exited', { code: '1' }).data.params, { code: '1' });
	});

	test('param reads own params only', () => {
		const error = new EngineRequestError({ code: 'file.exists', params: { actual: 'h' } });
		assert.deepStrictEqual([error.param('actual'), error.param('path'), error.param('constructor')], ['h', undefined, undefined]);
	});
});
