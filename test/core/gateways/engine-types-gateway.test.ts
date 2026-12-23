import * as assert from 'node:assert';
import { EngineTypesGateway } from '../../../src/core/gateways/engine-types-gateway.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import { EngineSession } from '../../support/engine-session.js';
import { RecordedReplies } from '../../support/recorded-replies.js';
import { Rejection } from '../../support/rejection.js';
import { WrongField } from '../../support/wrong-field.js';

suite('EngineTypesGateway', () => {
	const rows = [{ type: 'Invented', dir: 'Inventeds', enabled: true, dirExists: false }];
	const changed = { type: 'Invented', enabled: false, created: false };
	const engine = (): FakeEngineClient => new FakeEngineClient().on('types.list', rows).on('types.set_enabled', changed);

	test('maps the rows and sends the exact params', async () => {
		const fake = engine();
		const types = new EngineTypesGateway(fake);
		assert.deepStrictEqual(await types.list(), [{ type: 'Invented', enabled: true, dirExists: false }]);
		assert.deepStrictEqual(await types.setEnabled('Invented', false), undefined);
		assert.deepStrictEqual(fake.received, [{ method: 'types.list', params: {} }, { method: 'types.set_enabled', params: { type: 'Invented', enabled: false } }]);
	});

	test('a row with enabled "yes" is refused', async () => {
		const fake = engine().on('types.list', WrongField.in(rows, '0.enabled', 'yes'));
		assert.strictEqual(await Rejection.code(new EngineTypesGateway(fake).list()), 'client.protocol');
	});

	test('refuses every field of a wrong type', async () => {
		const ops = [
			{ method: 'types.list', call: (t: EngineTypesGateway) => t.list(),
				bad: [null, {}, ...['0', '0.type', '0.dir', '0.enabled', '0.dirExists'].map(at => WrongField.in(rows, at))] },
			{ method: 'types.set_enabled', call: (t: EngineTypesGateway) => t.setEnabled('Invented', false),
				bad: [null, [], ...['type', 'enabled', 'created'].map(at => WrongField.in(changed, at))] },
		] as const;
		for (const { method, call, bad } of ops) {
			for (const [i, spoiled] of bad.entries()) {
				assert.strictEqual(await Rejection.code(call(new EngineTypesGateway(engine().on(method, spoiled)))), 'client.protocol', `${method} #${i}`);
			}
		}
	});

	test('plays every recorded case', async () => {
		const { failures } = await new RecordedReplies({
			'types.list': e => new EngineTypesGateway(e).list(),
			'types.set_enabled': e => new EngineTypesGateway(e).setEnabled('Invented', true),
		}).play();
		assert.deepStrictEqual(failures, []);
	});

	suite('session', () => {
		let session: EngineSession | undefined;
		suiteSetup(async function () {
			session = EngineSession.open(this);
			await session.selectVault();
		});
		suiteTeardown(() => session?.close());

		test('switches a type on and off, and reads it back', async () => {
			const types = new EngineTypesGateway(session!.engine);
			const off = (await types.list()).find(row => !row.enabled);
			assert.ok(off);
			const row = async () => (await types.list()).find(r => r.type === off.type);
			await types.setEnabled(off.type, true);
			assert.deepStrictEqual(await row(), { type: off.type, enabled: true, dirExists: true });
			await types.setEnabled(off.type, false);
			assert.deepStrictEqual(await row(), { type: off.type, enabled: false, dirExists: true });
		});
	});
});
