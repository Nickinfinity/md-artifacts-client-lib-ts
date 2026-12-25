import * as assert from 'node:assert';
import * as fs from 'node:fs';
import { EngineVaultGateway } from '../../../src/core/gateways/engine-vault-gateway.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import { EngineSession } from '../../support/engine-session.js';
import { RecordedReplies } from '../../support/recorded-replies.js';
import { Rejection } from '../../support/rejection.js';
import { WrongField } from '../../support/wrong-field.js';

suite('EngineVaultGateway', () => {
	const config = { vault: '/v', source: 'default', configDir: '/c', defaultError: { code: 'config.invalid', params: { path: '/c/config.toml' } } };
	const inspected = { path: '/v', isObsidianVault: true, dirs: [{ type: 'Invented', dir: 'Inventeds', state: 'blocked' }], missingDefaults: ['Invented'] };
	const selected = { path: '/real/v', created: ['Inventeds'] };
	const engine = (): FakeEngineClient => new FakeEngineClient().on('config.get', config).on('vault.inspect', inspected).on('vault.select', selected);

	test('select sends exactly the path and createDefaults, and answers the engine path', async () => {
		for (const createDefaults of [true, false]) {
			const fake = engine();
			assert.deepStrictEqual(await new EngineVaultGateway(fake).select('/v', { createDefaults }), '/real/v');
			assert.deepStrictEqual(fake.received, [{ method: 'vault.select', params: { path: '/v', createDefaults } }]);
		}
	});

	test('maps current and inspect, and sends their exact params', async () => {
		const fake = engine();
		const vault = new EngineVaultGateway(fake);
		assert.deepStrictEqual(await vault.current(), '/v');
		assert.deepStrictEqual(await vault.inspect('/v'), { isObsidianVault: true, missingDefaults: ['Invented'] });
		assert.deepStrictEqual(fake.received, [{ method: 'config.get', params: {} }, { method: 'vault.inspect', params: { path: '/v' } }]);
		assert.deepStrictEqual(await new EngineVaultGateway(engine().on('config.get', { source: 'none' })).current(), undefined);
	});

	test('refuses every field of a wrong type', async () => {
		const ops = [
			{ method: 'config.get', reply: config, call: (v: EngineVaultGateway) => v.current(),
				fields: ['vault', 'source', 'configDir', 'defaultError', 'defaultError.code', 'defaultError.params'] },
			{ method: 'vault.inspect', reply: inspected, call: (v: EngineVaultGateway) => v.inspect('/v'),
				fields: ['path', 'isObsidianVault', 'dirs', 'dirs.0', 'dirs.0.type', 'dirs.0.dir', 'dirs.0.state', 'missingDefaults', 'missingDefaults.0'] },
			{ method: 'vault.select', reply: selected, call: (v: EngineVaultGateway) => v.select('/v', { createDefaults: false }),
				fields: ['path', 'created', 'created.0'] },
		] as const;
		for (const { method, reply, call, fields } of ops) {
			const bad = [null, [], ...fields.map(at => WrongField.in(reply, at))];
			for (const [i, spoiled] of bad.entries()) {
				const code = await Rejection.code(call(new EngineVaultGateway(engine().on(method, spoiled))));
				assert.strictEqual(code, 'client.protocol', `${method} ${fields[i - 2] ?? 'not a record'}`);
			}
		}
		const unknownState = WrongField.in(inspected, 'dirs.0.state', 'gone');
		assert.strictEqual(await Rejection.code(new EngineVaultGateway(engine().on('vault.inspect', unknownState)).inspect('/v')), 'client.protocol');
	});

	test('plays every recorded case', async () => {
		const { failures } = await new RecordedReplies({
			'config.get': e => new EngineVaultGateway(e).current(),
			'vault.inspect': e => new EngineVaultGateway(e).inspect('/v'),
			'vault.select': e => new EngineVaultGateway(e).select('/v', { createDefaults: true }),
		}).play();
		assert.deepStrictEqual(failures, []);
	});

	suite('session', () => {
		let session: EngineSession | undefined;
		suiteSetup(function () { session = EngineSession.open(this); });
		suiteTeardown(() => session?.close());

		test('inspects, selects and reads the choice back', async () => {
			const { engine: real, vault: folder } = session!;
			const vault = new EngineVaultGateway(real);
			assert.strictEqual(await vault.current(), undefined);
			const before = await vault.inspect(folder);
			assert.strictEqual(before.isObsidianVault, true);
			assert.ok(before.missingDefaults.length > 0);
			const root = await vault.select(folder, { createDefaults: true });
			assert.strictEqual(fs.realpathSync(root), fs.realpathSync(folder));
			assert.strictEqual(await vault.current(), root);
			assert.deepStrictEqual((await vault.inspect(root)).missingDefaults, []);
		});
	});
});
