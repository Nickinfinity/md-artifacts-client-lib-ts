import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { NoteDraft } from '../../../src/core/contracts/note.js';
import { EngineRequestError } from '../../../src/core/contracts/request-error.js';
import { EngineArtifactGateway } from '../../../src/core/gateways/engine-artifact-gateway.js';
import { KindCatalog } from '../../../src/core/kinds/kind-catalog.js';
import { NoteRef } from '../../../src/core/vault/note-ref.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import { EngineFixtures } from '../../support/engine-fixtures.js';
import { EngineSession } from '../../support/engine-session.js';
import { RecordedReplies } from '../../support/recorded-replies.js';
import { Rejection } from '../../support/rejection.js';
import { WrongField } from '../../support/wrong-field.js';

const REF = new NoteRef('Invented/a.md', 'old');
const WRITTEN = { path: 'Invented/b.md', hash: 'new' };
const VAR = { name: 'VK-a', defaultValue: 'd' };

const row = (type: string, content: 'code' | 'variables') =>
	({ type, dir: `${type}s`, contexts: ['editor'], defaultEnabled: true, writesFile: false, multiBlock: true, content });

const CATALOG = new KindCatalog([
	row('Holder', 'variables'), row('Variables', 'variables'),
	...['Invented', 'Snippet', 'Template', 'Command', 'AIPrompt', 'AIAgentsConfig'].map(type => row(type, 'code')),
]);
const kinds = () => Promise.resolve(CATALOG);

/** A full read reply of a type no engine has. */
const READ = {
	filePath: 'Invented/a.md', fileName: 'a', relativePath: 'a.md', hash: 'h1', code: 'top', vars: [],
	frontmatter: {
		artifactType: 'Invented', title: 'T', description: 'D', tags: ['t'], language: 'x', extension: 'tsx', provider: 'p',
		model: 'm', version: '1', env: 'e', target: 'f', index: true, paths: ['src', '../out'],
	},
	blocks: [
		{ heading: 'One', description: 'first', code: 'c1', fenceLang: 'bash', vars: [VAR, { name: 'VK-s', defaultValue: '', value: { z: ['1'] } }] },
		{ heading: 'Two', description: '', code: 'VK-b: 1', fenceLang: 'yaml VKs', vars: [] },
	],
	layout: { payload: 'flags', regions: [{ name: 'One', notes: 'n', rule: true }], notes: 'top notes' },
};

const LAYOUT = { layout: READ.layout, index: true, paths: ['src', '../out'] };

const NOTE = {
	ref: new NoteRef('Invented/a.md', 'h1'), name: 'a', isIndex: true,
	type: 'Invented', title: 'T', description: 'D', tags: ['t'],
	properties: { extension: 'tsx', provider: 'p', model: 'm', version: '1', env: 'e', target: 'f' },
	blocks: [
		{ heading: 'One', description: 'first', language: 'bash', code: 'c1', variables: [{ name: 'VK-a', value: 'd' }, { name: 'VK-s', value: { z: ['1'] } }] },
		{ heading: 'Two', description: '', language: 'yaml VKs', code: 'VK-b: 1', variables: [] },
	],
	layout: LAYOUT,
};

const DRAFT: NoteDraft = {
	type: 'Invented', title: 'T', description: 'D', tags: ['t'], properties: { extension: 'x' },
	blocks: [{ heading: 'H', description: 'B', language: 'l', code: 'c', variables: [{ name: 'VK-a', value: ['1'] }] }],
};

const MODEL = {
	artifactType: 'Invented', title: 'T', description: 'D', tags: ['t'], extension: 'x',
	blocks: [{ heading: 'H', description: 'B', language: 'l', code: 'c', vars: [{ name: 'VK-a', value: ['1'] }] }],
};

const TREE = {
	dirs: ['sub'],
	files: [
		{ path: 'Invented/a.md', name: 'a', title: 'A', description: 'about', tags: ['t'] },
		{ path: 'Invented/bad.md', name: 'bad', error: { code: 'file.too_large', params: { max: '1' } } },
	],
};

/** A gateway over a fake that answers one op. */
const rig = (op: Parameters<FakeEngineClient['on']>[0], reply: unknown) => {
	const engine = new FakeEngineClient().on(op, reply);
	return { engine, gateway: new EngineArtifactGateway(engine, kinds) };
};

const deep = (wrap: (inner: unknown) => unknown): never => {
	let value: unknown = 'x';
	for (let i = 0; i < 100_000; i++) { value = wrap(value); }
	return value as never;
};

suite('EngineArtifactGateway', () => {
	test('list maps the level and keeps the error of a row', async () => {
		const { engine, gateway } = rig('artifact.tree', TREE);
		assert.deepStrictEqual(await gateway.list('Invented'), {
			folders: ['sub'],
			notes: [
				{ path: 'Invented/a.md', name: 'a', title: 'A', description: 'about' },
				{ path: 'Invented/bad.md', name: 'bad', title: '', description: '', error: { code: 'file.too_large', params: { max: '1' } } },
			],
		});
		await gateway.list('Invented', 'sub');
		assert.deepStrictEqual(engine.received, [
			{ method: 'artifact.tree', params: { type: 'Invented' } },
			{ method: 'artifact.tree', params: { type: 'Invented', dir: 'sub' } },
		]);
	});

	test('read maps the whole note', async () => {
		const { engine, gateway } = rig('artifact.read', READ);
		assert.deepStrictEqual(await gateway.read('Invented/a.md'), NOTE);
		assert.deepStrictEqual(engine.received, [{ method: 'artifact.read', params: { path: 'Invented/a.md' } }]);
	});

	test('read rejects when the facts of the kinds do', async () => {
		const engine = new FakeEngineClient().on('artifact.read', READ);
		const failing = () => Promise.reject(EngineRequestError.client('client.unavailable'));
		assert.strictEqual(await Rejection.code(new EngineArtifactGateway(engine, failing).read('Invented/a.md')), 'client.unavailable');
	});

	test('read refuses a note of a type whose facts are not understood, and never guesses what it holds', async () => {
		const engine = new FakeEngineClient().on('artifact.read', READ);
		const refusing = new KindCatalog([{ ...row('Invented', 'variables'), defaultEnabled: 'x' }]);
		const gateway = new EngineArtifactGateway(engine, () => Promise.resolve(refusing));
		assert.strictEqual(await Rejection.code(gateway.read('Invented/a.md')), 'client.protocol');
	});

	test('read without blocks gives one block from the top level', async () => {
		const reply = { ...READ, frontmatter: { artifactType: 'Invented', language: 'sh' }, blocks: [], vars: [VAR], layout: undefined };
		assert.deepStrictEqual(await rig('artifact.read', reply).gateway.read('Invented/a.md'), {
			ref: NOTE.ref, name: 'a', isIndex: false, type: 'Invented', title: '', description: '', tags: [], properties: {},
			blocks: [{ heading: '', description: '', language: 'sh', code: 'top', variables: [{ name: 'VK-a', value: 'd' }] }],
			layout: {},
		});
	});

	test('a note of variables has no language and no code', async () => {
		const recorded = new EngineFixtures().opCases().find(c => c.method === 'artifact.read' && c.name === 'ok_structured');
		const note = await rig('artifact.read', recorded?.expect).gateway.read('Variables/structured.md');
		assert.deepStrictEqual(note.blocks, [{ heading: '', description: '', language: '', code: '', variables: [{ name: 'VK-db', value: { alpha: 'a', zeta: 'z' } }] }]);
	});

	test('only a kind that holds variables has no language and no code', async () => {
		const fence = { heading: '', description: '', code: 'VK-a: 1', fenceLang: 'yaml VKs', vars: [] };
		const parts = async (artifactType: string) => {
			const reply = { ...READ, frontmatter: { artifactType }, blocks: [fence, { ...fence, fenceLang: 'bash' }] };
			const { blocks } = await rig('artifact.read', reply).gateway.read('a');
			return blocks.map(({ language, code }) => [language, code]);
		};
		const kept = [['yaml VKs', 'VK-a: 1'], ['bash', 'VK-a: 1']];
		assert.deepStrictEqual(await parts('Holder'), [['', ''], ['', '']]);
		assert.deepStrictEqual(await parts('Invented'), kept);
		// The engine reads a note only as a type it lists; anything else is not guessed.
		assert.strictEqual(await Rejection.code(parts('Unlisted')), 'client.unknown_type');
	});

	test('a conflict is passed on and nothing is sent again', async () => {
		const conflict = new EngineRequestError({ code: 'file.conflict', params: { actual: 'other' } });
		for (const [op, call] of [
			['artifact.create', (g: EngineArtifactGateway) => g.create('a', DRAFT)],
			['artifact.update', (g: EngineArtifactGateway) => g.update(REF, DRAFT)],
			['artifact.patch', (g: EngineArtifactGateway) => g.patchDescription(REF, 'd')],
			['artifact.patch', (g: EngineArtifactGateway) => g.patchCode(REF, 'c')],
			['artifact.delete', (g: EngineArtifactGateway) => g.delete(REF)],
		] as const) {
			const { engine, gateway } = rig(op, conflict);
			assert.deepStrictEqual([await Rejection.code(call(gateway)), engine.received.length], ['file.conflict', 1], `${op}`);
		}
	});

	test('create sends the model and returns the path of the reply', async () => {
		const { engine, gateway } = rig('artifact.create', WRITTEN);
		assert.deepStrictEqual(await gateway.create('Invented/asked.md', DRAFT), new NoteRef('Invented/b.md', 'new'));
		assert.deepStrictEqual(engine.received, [{ method: 'artifact.create', params: { path: 'Invented/asked.md', model: MODEL } }]);
	});

	test('update sends the hash of the ref and returns the next one', async () => {
		const { engine, gateway } = rig('artifact.update', WRITTEN);
		assert.deepStrictEqual(await gateway.update(REF, DRAFT), new NoteRef('Invented/a.md', 'new'));
		assert.deepStrictEqual(engine.received, [{ method: 'artifact.update', params: { path: 'Invented/a.md', expectedHash: 'old', model: MODEL } }]);
	});

	test('layout, index, paths and the fields of a type go back unchanged', async () => {
		const engine = new FakeEngineClient().on('artifact.read', READ).on('artifact.update', WRITTEN);
		const gateway = new EngineArtifactGateway(engine, kinds);
		const note = await gateway.read('Invented/a.md');
		await gateway.update(note.ref, note);
		const { model } = engine.received[1].params as { model: Record<string, unknown> };
		const { blocks: _, ...head } = model;
		const { language: __, ...frontmatter } = READ.frontmatter;
		assert.deepStrictEqual(head, { ...frontmatter, layout: READ.layout });
	});

	test('a field of a layout that 2.4 does not know is not handed back', async () => {
		const layout = { ...READ.layout, extra: 1, regions: [{ name: 'One', notes: 'n', rule: true, extra: 1 }] };
		assert.deepStrictEqual((await rig('artifact.read', { ...READ, layout }).gateway.read('a')).layout, LAYOUT);
	});

	test('patchDescription sends the edit', async () => {
		const { engine, gateway } = rig('artifact.patch', WRITTEN);
		assert.deepStrictEqual(await gateway.patchDescription(REF, 'said'), new NoteRef('Invented/a.md', 'new'));
		assert.deepStrictEqual(engine.received, [{ method: 'artifact.patch', params: { path: 'Invented/a.md', expectedHash: 'old', edit: { field: 'description', value: 'said' } } }]);
	});

	test('patchCode names a block only when given one', async () => {
		const { engine, gateway } = rig('artifact.patch', WRITTEN);
		assert.deepStrictEqual(await gateway.patchCode(REF, 'run', { index: 1, heading: 'Two' }), new NoteRef('Invented/a.md', 'new'));
		await gateway.patchCode(REF, 'run');
		assert.deepStrictEqual(engine.received.map(r => (r.params as { edit: unknown }).edit), [
			{ field: 'code', code: 'run', block: 1, heading: 'Two' }, { field: 'code', code: 'run' },
		]);
		assert.deepStrictEqual(engine.received[1].params, { path: 'Invented/a.md', expectedHash: 'old', edit: { field: 'code', code: 'run' } });
	});

	test('delete sends the hash and returns nothing', async () => {
		const { engine, gateway } = rig('artifact.delete', { path: 'Invented/a.md' });
		assert.strictEqual(await gateway.delete(REF), undefined);
		assert.deepStrictEqual(engine.received, [{ method: 'artifact.delete', params: { path: 'Invented/a.md', expectedHash: 'old' } }]);
	});
});

suite('EngineArtifactGateway: guards', () => {
	const refused = async (op: Parameters<typeof rig>[0], good: unknown, call: (g: EngineArtifactGateway) => Promise<unknown>, fields: readonly string[]) => {
		assert.strictEqual(await Rejection.code(call(rig(op, good).gateway)), 'resolved');
		for (const field of fields) {
			assert.strictEqual(await Rejection.code(call(rig(op, WrongField.in(good, field)).gateway)), 'client.protocol', `${op} ${field}`);
		}
		assert.strictEqual(await Rejection.code(call(rig(op, null).gateway)), 'client.protocol', `${op} null`);
	};

	test('tree', () => refused('artifact.tree', TREE, g => g.list('Invented'), [
		'dirs', 'dirs.0', 'files', 'files.0', 'files.0.path', 'files.0.name', 'files.0.title', 'files.0.description',
		'files.1.error', 'files.1.error.code', 'files.1.error.params',
	]));

	test('read', () => refused('artifact.read', READ, g => g.read('a'), [
		'filePath', 'fileName', 'hash', 'code', 'vars', 'vars.0', 'blocks', 'blocks.0', 'blocks.0.heading', 'blocks.0.description',
		'blocks.0.code', 'blocks.0.fenceLang', 'blocks.0.vars', 'blocks.0.vars.0', 'blocks.0.vars.0.name', 'blocks.0.vars.0.defaultValue',
		'blocks.0.vars.1.value', 'frontmatter',
		...['artifactType', 'title', 'description', 'tags', 'extension', 'provider', 'model', 'version', 'env', 'target', 'language', 'index', 'paths'].map(k => `frontmatter.${k}`),
		'layout', 'layout.payload', 'layout.notes', 'layout.regions', 'layout.regions.0', 'layout.regions.0.name', 'layout.regions.0.notes', 'layout.regions.0.rule',
	]));

	for (const [op, call] of [
		['artifact.create', (g: EngineArtifactGateway) => g.create('a', DRAFT)],
		['artifact.update', (g: EngineArtifactGateway) => g.update(REF, DRAFT)],
		['artifact.patch', (g: EngineArtifactGateway) => g.patchDescription(REF, 'd')],
		['artifact.patch', (g: EngineArtifactGateway) => g.patchCode(REF, 'c')],
	] as const) {
		test(`${op} reply`, () => refused(op, WRITTEN, call, ['path', 'hash']));
	}

	test('delete reply', () => refused('artifact.delete', { path: 'a' }, g => g.delete(REF), ['path']));
});

suite('EngineArtifactGateway: hostile drafts', () => {
	/** Both writes of a draft, with what reached the engine. */
	const write = async (draft: NoteDraft) => {
		const engine = new FakeEngineClient().on('artifact.create', WRITTEN).on('artifact.update', WRITTEN);
		const gateway = new EngineArtifactGateway(engine, kinds);
		const codes = [await Rejection.code(gateway.create('a', draft)), await Rejection.code(gateway.update(REF, draft))];
		return { codes, sent: engine.received.map(r => (r.params as { model: unknown }).model) };
	};
	// Only the count of what was sent: a failed assertion that prints a deep value ends mocha with exit 0.
	const refused = async (draft: NoteDraft, code = 'client.protocol') => {
		const { codes, sent } = await write(draft);
		assert.deepStrictEqual({ codes, sent: sent.length }, { codes: [code, code], sent: 0 });
	};

	test('a property never replaces a field of the draft', async () => {
		const properties = { artifactType: 'x', blocks: 'x', layout: 'x', index: 'x', paths: 'x' };
		const { sent } = await write({ ...DRAFT, properties });
		const { extension: _, ...plain } = MODEL;
		assert.deepStrictEqual(sent, [plain, plain]);
	});

	test('a value nested 100,000 deep is refused', async () => {
		const [block] = DRAFT.blocks;
		for (const wrap of [(v: unknown) => [v], (v: unknown) => ({ a: v }), (v: unknown) => [{ a: v }]]) {
			await refused({ ...DRAFT, properties: { extension: deep(wrap) } });
			await refused({ ...DRAFT, blocks: [{ ...block, variables: [{ name: 'VK-a', value: deep(wrap) }] }] }, 'protocol.parse_error');
		}
	});

	test('a layout of another shape is refused and nothing is sent', async () => {
		for (const layout of [null, 'x', [], { layout: 'x' }, { layout: { payload: 'other' } }, { layout: { regions: [{}] } }, { index: 'yes' }, { paths: 'src' }, { paths: [1] }]) {
			await refused({ ...DRAFT, layout: layout as never });
		}
	});

	test('an unknown key of a layout never reaches the params', async () => {
		const layout = { ...LAYOUT, artifactType: 'x', blocks: 'x', title: 'x', layout: { ...READ.layout, extra: deep(v => [v]) } };
		const { sent } = await write({ ...DRAFT, layout });
		// First and alone: it fails without printing the deep value.
		assert.ok(sent.length === 2 && !JSON.stringify(sent).includes('extra'));
		assert.deepStrictEqual(sent, [{ ...MODEL, ...LAYOUT }, { ...MODEL, ...LAYOUT }]);
	});
});

suite('EngineArtifactGateway: recorded', () => {
	test('every case of its ops maps or passes its code on', async () => {
		const gateway = (engine: FakeEngineClient) => new EngineArtifactGateway(engine, kinds);
		const { failures } = await new RecordedReplies({
			'artifact.tree': e => gateway(e).list('Invented'),
			'artifact.read': e => gateway(e).read('a'),
			'artifact.create': e => gateway(e).create('a', DRAFT),
			'artifact.update': e => gateway(e).update(REF, DRAFT),
			'artifact.patch': e => gateway(e).patchCode(REF, 'c'),
			'artifact.delete': e => gateway(e).delete(REF),
		}).play();
		assert.deepStrictEqual(failures, []);
	});
});

suite('EngineArtifactGateway: session', () => {
	let session: EngineSession;
	let gateway: EngineArtifactGateway;

	suiteSetup(async function () {
		session = EngineSession.open(this);
		await session.selectVault();
		for (const type of ['Snippet', 'Template', 'Variables']) { await session.engine.request('types.set_enabled', { type, enabled: true }); }
		gateway = new EngineArtifactGateway(session.engine, kinds);
	});
	suiteTeardown(() => session?.close());

	const life = async (file: string, draft: NoteDraft) => {
		const created = await gateway.create(file, draft);
		assert.strictEqual(created.path, file);
		const first = await gateway.read(file);
		const { ref, name, isIndex, layout, ...content } = first;
		assert.deepStrictEqual([ref, isIndex, content], [created, false, draft]);
		const [folder] = file.split('/');
		assert.ok((await gateway.list(draft.type)).notes.some(note => note.path === file && note.name === name && note.title === draft.title), folder);
		const updated = await gateway.update(ref, { ...first, tags: ['next'] });
		assert.deepStrictEqual((await gateway.read(file)).tags, ['next']);
		assert.strictEqual(await Rejection.code(gateway.delete(ref)), 'file.conflict');
		const described = await gateway.patchDescription(updated, 'patched');
		assert.strictEqual((await gateway.read(file)).description, 'patched');
		return described;
	};

	test('the deepest value that is sent gets the answer of the engine, in the deepest place of a request', async () => {
		let value: unknown = '1';
		for (let i = 0; i < 100; i++) { value = { a: value }; }
		const [block] = DRAFT.blocks;
		const draft = { ...DRAFT, type: 'Snippet', properties: {}, blocks: [{ ...block, variables: [{ name: 'VK-a', value }] }] } as NoteDraft;
		assert.strictEqual(await Rejection.code(gateway.create('Snippets/deep.md', draft)), 'vks.limit');
	});

	test('a note of code with a field of its type', async () => {
		const ref = await life('Snippets/one.md', {
			type: 'Snippet', title: 'one', description: 'D', tags: ['t'], properties: {},
			blocks: ['One', 'Two'].map(heading => ({ heading, description: '', language: 'bash', code: `echo ${heading}`, variables: [] })),
		});
		const patched = await gateway.patchCode(ref, 'echo 2', { index: 1, heading: 'Two' });
		assert.deepStrictEqual((await gateway.read(ref.path)).blocks.map(b => b.code), ['echo One', 'echo 2']);
		await gateway.delete(patched);
		assert.strictEqual(await Rejection.code(gateway.read(ref.path)), 'path.not_found');
		await life('Templates/two.md', {
			type: 'Template', title: 'two', description: '', tags: [], properties: { target: 'two.ts' },
			blocks: [{ heading: '', description: '', language: 'ts', code: 'x', variables: [] }],
		});
	});

	test('a note of variables', async () => {
		await life('Variables/vars.md', {
			type: 'Variables', title: 'vars', description: '', tags: [], properties: {},
			blocks: [{ heading: '', description: '', language: '', code: '', variables: [{ name: 'VK-db', value: { host: 'h' } }] }],
		});
	});

	test('a save keeps the variables fence of a note of code', async () => {
		const two = '## Two\n\n```yaml VKs\n# why\nVK-b: 1\n```\n';
		const onDisk = path.join(session.vault, 'Snippets/fence.md');
		fs.writeFileSync(onDisk, `---\nartifactType: Snippet\ntitle: fence\n---\n\n## One\n\n\`\`\`bash\necho 1\n\`\`\`\n\n${two}`);
		const note = await gateway.read('Snippets/fence.md');
		await gateway.update(note.ref, { ...note, description: 'changed' });
		const after = fs.readFileSync(onDisk, 'utf8');
		assert.ok(after.includes('changed') && after.includes(two), after);
	});

	test('a save keeps index, paths and the notes of a flagged file', async () => {
		const files = {
			'Templates/idx.md': '---\nartifactType: Template\ntitle: idx\nindex: true\npaths:\n  - src/components\n---\n\n1. [[two]]\n',
			'Templates/flag.md': '---\nartifactType: Template\ntitle: flag\n---\n\nScratch notes.\n\n%%oa:start%%\nbody\n%%oa:end%%\n',
		};
		for (const [file, text] of Object.entries(files)) {
			const onDisk = path.join(session.vault, file);
			fs.writeFileSync(onDisk, text);
			const note = await gateway.read(file);
			await gateway.update(note.ref, { ...note, description: 'kept' });
			const after = fs.readFileSync(onDisk, 'utf8');
			assert.strictEqual(after.replace('description: kept\n', ''), text);
		}
	});
});
