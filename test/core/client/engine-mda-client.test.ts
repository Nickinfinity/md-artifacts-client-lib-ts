import * as assert from 'node:assert';
import { EngineMdaClient } from '../../../src/core/client/engine-mda-client.js';
import type { InitializeResult } from '../../../src/core/engine/ops.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import { EngineFixtures } from '../../support/engine-fixtures.js';
import { Rejection } from '../../support/rejection.js';
suite('EngineMdaClient', () => {
	test('kinds asks once, use hands on the decorated engine, life goes to the supervisor', async () => {
		const requests = new FakeEngineClient().on('config.get', { source: 'none' });
		const calls: string[] = [];
		const engine = { info: undefined as InitializeResult | undefined, restart: () => { calls.push('restart'); }, dispose: () => { calls.push('dispose'); } };
		const ask = requests.request.bind(requests);
		requests.request = async (m, p) => { engine.info = new EngineFixtures().initializeReply(); return ask(m, p); };
		const client = new EngineMdaClient(requests, engine);
		const kinds = await client.kinds();
		assert.deepStrictEqual(kinds.list().map(k => k.content), ['code', 'code', 'code', 'code', 'variables', 'code']);
		assert.deepStrictEqual(kinds.list().map(({ content: _, ...k }) => k), new EngineFixtures().initializeReply().types);
		await client.kinds();
		assert.strictEqual(requests.received.length, 1);
		assert.strictEqual(client.use({ create: port => port }), requests);
		client.restart(); client.dispose();
		assert.deepStrictEqual(calls, ['restart', 'dispose']);
	});

	test('a wrong fact of the handshake is not repaired: that type is refused, the others stay', async () => {
		const { types, ...head } = new EngineFixtures().initializeReply();
		const [first, ...rest] = types;
		for (const wrong of [{ defaultEnabled: 'true' }, { language: null }, { outputNameKey: null }]) {
			const info: InitializeResult = { ...head, types: [{ ...first, ...wrong }, ...rest] };
			const client = new EngineMdaClient(new FakeEngineClient(), { info, restart: () => {}, dispose: () => {} });
			const kinds = await client.kinds();
			assert.strictEqual(await Rejection.code((async () => kinds.get(first.type))()), 'client.protocol', JSON.stringify(wrong));
			assert.deepStrictEqual(kinds.list().map(({ type }) => type), rest.map(({ type }) => type));
		}
	});

	test('a read asks the catalog of this client what the note holds', async () => {
		const read = async (type: string) => {
			const vars = [{ name: 'VK-a', defaultValue: '1' }];
			const reply = { filePath: 'a.md', fileName: 'a', hash: 'h', code: 'VK-a: 1', vars, blocks: [], frontmatter: { artifactType: type, language: 'yaml VKs' } };
			const engine = { info: new EngineFixtures().initializeReply(), restart: () => {}, dispose: () => {} };
			const { blocks: [{ language, code }] } = await new EngineMdaClient(new FakeEngineClient().on('artifact.read', reply), engine).artifacts.read('a.md');
			return [language, code];
		};
		const { types } = new EngineFixtures().initializeReply();
		const variables = types.find(row => row.language === undefined);
		const code = types.find(row => row.language !== undefined);
		assert.ok(variables && code);
		assert.deepStrictEqual([await read(variables.type), await read(code.type)], [['', ''], ['yaml VKs', 'VK-a: 1']]);
	});
});
