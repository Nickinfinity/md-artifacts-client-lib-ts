import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { EngineIndexGateway } from '../../../src/core/features/indexes/engine-index-gateway.js';
import { IndexFeature } from '../../../src/core/features/indexes/index-feature.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import { EngineSession } from '../../support/engine-session.js';
import { RecordedReplies } from '../../support/recorded-replies.js';
import { Rejection } from '../../support/rejection.js';
import { WrongField } from '../../support/wrong-field.js';

const REPLY = {
	steps: [
		{ raw: 'a', relPath: 's/a.md', relDir: 's', candidates: ['s', 'lib'] },
		{ raw: 'b|B', relPath: 'b.md', relDir: '', candidates: [], skip: { code: 'artifact.not_whole_file', params: { type: 'Snippet' } } },
	],
	rejected: [{ raw: '../x', code: 'path.parent_segment' }],
};

const planned = (reply: unknown, index = 'D/sub/i.md') =>
	new EngineIndexGateway(new FakeEngineClient().on('index.plan', reply)).plan(index, { mirrorFrom: '' });

suite('EngineIndexGateway', () => {
	test('sends an empty mirrorFrom, not a missing key', async () => {
		const engine = new FakeEngineClient().on('index.plan', REPLY);
		await new EngineIndexGateway(engine).plan('D/sub/i.md', { mirrorFrom: '' });
		assert.deepStrictEqual(engine.received, [{ method: 'index.plan', params: { path: 'D/sub/i.md', mirrorFrom: '' } }]);
	});

	test('maps a whole reply to domain values', async () => {
		assert.deepStrictEqual(await planned(REPLY), {
			steps: [
				{ link: 'a', path: 'D/sub/s/a.md', destinations: [{ folder: 's', mirrored: true }, { folder: 'lib', mirrored: false }] },
				{ link: 'b|B', path: 'D/sub/b.md', destinations: [], skip: { code: 'artifact.not_whole_file', params: { type: 'Snippet' } } },
			],
			rejected: [{ link: '../x', code: 'path.parent_segment' }],
		});
	});

	test('starts a step at the root for an index at the root', async () => {
		assert.strictEqual((await planned(REPLY, 'i.md')).steps[0].path, 's/a.md');
	});

	test('refuses a reply of another shape with client.protocol', async () => {
		assert.strictEqual(await Rejection.code(planned(null)), 'client.protocol');
		const fields = [
			'steps', 'steps.0', 'steps.0.raw', 'steps.0.relPath', 'steps.0.relDir', 'steps.0.candidates', 'steps.0.candidates.0',
			'steps.1.skip', 'steps.1.skip.code', 'steps.1.skip.params', 'steps.1.skip.params.type',
			'rejected', 'rejected.0', 'rejected.0.raw', 'rejected.0.code',
		];
		for (const field of fields) {
			assert.strictEqual(await Rejection.code(planned(WrongField.in(REPLY, field))), 'client.protocol', field);
		}
	});

	test('plays every recorded case', async () => {
		const recorded = new RecordedReplies({ 'index.plan': engine => new EngineIndexGateway(engine).plan('Templates/index.md', { mirrorFrom: '' }) });
		assert.deepStrictEqual(await recorded.play(), { counts: { 'index.plan': '2/7' }, failures: [] });
	});

	test('IndexFeature builds the gateway on the port and sends nothing', async () => {
		const engine = new FakeEngineClient().on('index.plan', REPLY);
		const indexes = new IndexFeature().create(engine);
		assert.deepStrictEqual(engine.received, []);
		assert.strictEqual((await indexes.plan('i.md', { mirrorFrom: '' })).steps.length, 2);
	});
});

suite('EngineIndexGateway session', function () {
	this.timeout(20000);
	let session: EngineSession;
	const note = (at: string, head: string, body: string) => {
		const file = path.join(session.vault, at);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, `---\nartifactType: Template\ntitle: T\n${head}---\n\n${body}\n`);
	};

	suiteSetup(async function () {
		session = EngineSession.open(this);
		await session.selectVault();
		note('Templates/sub/s/a.md', '', '```ts\nx\n```');
		note('Templates/sub/i.md', 'index: true\npaths: [lib]\n', '1. [[s/a]]\n2. [[../x]]');
	});
	suiteTeardown(() => session?.close());

	test('plans an index in a subfolder with the vault path of the linked note', async () => {
		const plan = await new EngineIndexGateway(session.engine).plan('Templates/sub/i.md', { mirrorFrom: 'src' });
		assert.deepStrictEqual(plan, {
			steps: [{ link: 's/a', path: 'Templates/sub/s/a.md', destinations: [{ folder: 'src/s', mirrored: true }, { folder: 'lib', mirrored: false }] }],
			rejected: [{ link: '../x', code: 'path.parent_segment' }],
		});
		assert.ok(fs.existsSync(path.join(session.vault, plan.steps[0].path)));
	});
});
