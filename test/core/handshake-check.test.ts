import * as assert from 'node:assert';
import { HandshakeCheck, REQUIRED_PROTOCOL } from '../../src/core/engine/handshake-check.js';
import { EngineRequestError, type EngineErrorData } from '../../src/core/contracts/request-error.js';
import { EngineFixtures } from '../support/engine-fixtures.js';

suite('HandshakeCheck', () => {
	const fixtures = new EngineFixtures();
	const pairs = [
		{ type: 'Snippet', dir: 'Snippets' },
		{ type: 'Command', dir: 'Commands' },
	];
	const check = new HandshakeCheck(REQUIRED_PROTOCOL, pairs);

	const reply = (over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> =>
		({ ...fixtures.initializeReply(), ...over });
	const refuses = (value: unknown, data: EngineErrorData): void => {
		assert.throws(() => check.accept(value), { name: 'EngineRequestError', data }, JSON.stringify(value));
	};
	const malformed: EngineErrorData = { code: 'client.protocol', params: {} };
	const incompatible = (protocol: string): EngineErrorData =>
		({ code: 'client.incompatible', params: { engine: '0.14.0', protocol } });

	test('the version to send is 2.4', () => {
		assert.strictEqual(check.protocol, '2.4');
	});

	test('accepts 2.4 and 2.10 and gives back the same object', () => {
		for (const protocol of ['2.4', '2.10']) {
			const value = reply({ protocol });
			assert.strictEqual(check.accept(value), value);
		}
	});

	test('refuses an old, foreign or misspelled version', () => {
		for (const protocol of ['2.3', '1.4', '3.0', '2.4.junk', '0x2.4', ' 2.4', '2.4\n', '2.Infinity']) {
			refuses(reply({ protocol }), incompatible(protocol));
		}
	});

	test('refuses a reply of the wrong shape', () => {
		for (const value of [null, [], 'x', reply({ protocol: undefined }), reply({ engine: 5 }), reply({ types: {} }), reply({ types: [1] })]) {
			refuses(value, malformed);
		}
	});

	test('refuses a wrong type in each field of TypeInfo', () => {
		const [first, ...rest] = fixtures.initializeReply().types;
		const wrong: readonly Readonly<Record<string, unknown>>[] = [
			{ type: 1 }, { dir: null }, { contexts: [1] }, { contexts: 'editor' }, { defaultEnabled: 'true' },
			{ writesFile: 0 }, { outputNameKey: 5 }, { multiBlock: undefined },
			{ language: 'bash' }, { language: null }, { language: { mode: 1, default: '' } }, { language: { mode: 'free' } },
		];
		for (const over of wrong) {
			refuses(reply({ types: [{ ...first, ...over }, ...rest] }), malformed);
		}
	});

	test('checks the version before the shape of types', () => {
		refuses(reply({ protocol: '3.0', types: [1] }), incompatible('3.0'));
	});

	test('accepts an unknown field and an unknown context', () => {
		const types = fixtures.initializeReply().types.map(t => ({ ...t, contexts: ['moon'], extra: 1 }));
		const value = reply({ types, extra: true });
		assert.strictEqual(check.accept(value), value);
	});

	test('names the missing pair', () => {
		const types = fixtures.initializeReply().types.filter(t => t.type !== 'Command');
		refuses(reply({ types }), { code: 'client.incompatible', params: { missing: 'Command:Commands' } });
	});

	test('a known type in another folder is missing', () => {
		const types = fixtures.initializeReply().types.map(t => t.type === 'Command' ? { ...t, dir: 'Elsewhere' } : t);
		refuses(reply({ types }), { code: 'client.incompatible', params: { missing: 'Command:Commands' } });
	});

	test('names every missing pair, sorted', () => {
		refuses(reply({ types: [] }), { code: 'client.incompatible', params: { missing: 'Command:Commands,Snippet:Snippets' } });
	});

	test('a colon in a name does not forge a pair', () => {
		const forger = new HandshakeCheck(REQUIRED_PROTOCOL, [{ type: 'a', dir: 'b:c' }]);
		const types = [{ ...fixtures.initializeReply().types[0], type: 'a:b', dir: 'c' }];
		assert.throws(() => forger.accept(reply({ types })), { data: { code: 'client.incompatible', params: { missing: 'a:b:c' } } });
	});

	test('refuses an engine version that could forge a log line', () => {
		for (const engine of ['1\ns3cret', '', 'x'.repeat(65)]) {
			refuses(reply({ engine }), malformed);
		}
	});

	test('refuses a version number too long to compare', () => {
		for (const protocol of ['2.1234567890', '0000000002.4']) {
			refuses(reply({ protocol }), incompatible(protocol));
		}
	});

	test('translates a rejected initialize and passes no engine code on', () => {
		const mismatch = 'protocol.version_mismatch';
		const cases: readonly (readonly [unknown, EngineErrorData])[] = [
			[new EngineRequestError({ code: mismatch, params: { client: '2.4', server: '3.0' } }), { code: 'client.incompatible', params: { protocol: '3.0' } }],
			[new EngineRequestError({ code: mismatch, params: {} }), { code: 'client.incompatible', params: {} }],
			[new EngineRequestError({ code: 'client.incompatible', params: { engine: 's3cret' } }), malformed],
			[new Error('s3cret'), malformed],
		];
		for (const [error, data] of cases) {
			const refusal = check.refusal(error);
			assert.ok(refusal instanceof EngineRequestError);
			assert.deepStrictEqual(refusal.data, data);
		}
	});
});
