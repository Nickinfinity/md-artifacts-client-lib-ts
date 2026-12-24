import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { EngineRequestError } from '../../../src/core/contracts/request-error.js';
import type { VariableValue } from '../../../src/core/contracts/note.js';
import type { EngineMethod } from '../../../src/core/engine/ops.js';
import { EngineVariablesGateway } from '../../../src/core/features/variables/engine-variables-gateway.js';
import { VariablesFeature } from '../../../src/core/features/variables/variables-feature.js';
import type { VariableSet, VariablesFile, VariablesGateway } from '../../../src/core/features/variables/variables-gateway.js';
import { NoteRef } from '../../../src/core/vault/note-ref.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import { EngineSession } from '../../support/engine-session.js';
import { RecordedReplies } from '../../support/recorded-replies.js';
import { Rejection } from '../../support/rejection.js';
import { WrongField } from '../../support/wrong-field.js';

const ref = new NoteRef('Variables/a.md', 'h1');
const whole: VariableSet = { index: 1, heading: 'Dev', description: 'd', variables: [{ name: 'VK-z', value: '1' }] };
const subset = { index: 1, heading: 'Dev' };
const written = { path: 'Variables/a.md', hash: 'h2', extra: 1 };
const draft = { title: 'T', description: 'D', tags: ['t'], values: { 'VK-a': '1' } };

/** One row per edit: op, call with a whole set, params after `path` and `expectedHash`. */
const EDITS: readonly [EngineMethod, (g: VariablesGateway) => Promise<NoteRef>, object][] = [
	['vars.meta.tags', g => g.setTags(ref, ['api']), { tags: ['api'] }],
	['vars.subset.add', g => g.addSet(ref, 'Stage'), { heading: 'Stage' }],
	['vars.subset.rename', g => g.renameSet(ref, whole, 'Local'), { subset, heading: 'Local' }],
	['vars.subset.describe', g => g.describeSet(ref, whole, 'mine'), { subset, description: 'mine' }],
	['vars.subset.delete', g => g.deleteSet(ref, whole), { subset }],
	['vars.var.add', g => g.addVariable(ref, whole, { name: 'VK-a', value: ['1'] }), { subset, name: 'VK-a', value: ['1'] }],
	['vars.var.set', g => g.setVariable(ref, whole, { name: 'VK-a', value: { b: '1' } }), { subset, name: 'VK-a', value: { b: '1' } }],
	['vars.var.rename', g => g.renameVariable(ref, whole, 'VK-a', 'VK-b'), { subset, name: 'VK-a', newName: 'VK-b' }],
	['vars.var.delete', g => g.deleteVariable(ref, whole, 'VK-a'), { subset, name: 'VK-a' }],
];

const CREATES: readonly [EngineMethod, (g: VariablesGateway) => Promise<NoteRef>, object][] = [
	['vars.file.new', g => g.createFile('Local dev'), { title: 'Local dev' }],
	['varsets.save', g => g.saveValues({ ...draft, extra: 'no' } as typeof draft), draft],
];

const listing = {
	files: [
		{
			path: 'Variables/a.md', name: 'a', title: 'A', description: 'about', tags: ['api'], shape: 'sets', extra: 1,
			subsets: [{ index: 0, heading: 'Dev', description: 'd', extra: 1,
				vars: [{ name: 'VK-a', defaultValue: 'x' }, { name: 'VK-b', defaultValue: '', value: { u: '1' } }],
				varsError: { code: 'vks.bad', params: { name: 'VK-c' } } }],
			varsError: { code: 'vars.second', params: {} }, error: { code: 'file.first' },
		},
		{ path: 'Variables/b.md', name: 'b', shape: 'flat', subsets: [], varsError: { code: 'artifact.vars_invalid', params: { path: 'p' } } },
		{ path: 'Variables/c.md', name: 'c', shape: 'blank', subsets: [] },
	],
};

const applied = {
	values: { 'VK-a': '1', 'VK-b': ['2'] }, extra: 1,
	changes: [
		{ name: 'VK-a', oldValue: '', newValue: '1', action: 'filled', extra: 1 },
		{ name: 'VK-b', oldValue: 'o', newValue: ['2'], action: 'overridden' },
		{ name: 'VK-c', oldValue: 'k', newValue: 'k', action: 'kept' },
	],
};

const gateway = (op: EngineMethod, reply: unknown): { engine: FakeEngineClient; variables: VariablesGateway } => {
	const engine = new FakeEngineClient().on(op, reply);
	return { engine, variables: new EngineVariablesGateway(engine) };
};

suite('EngineVariablesGateway params and values', () => {
	for (const [op, call, params] of EDITS) {
		test(`${op} sends its params and returns the next ref`, async () => {
			const { engine, variables } = gateway(op, written);
			assert.deepStrictEqual(await call(variables), new NoteRef('Variables/a.md', 'h2'));
			assert.deepStrictEqual(engine.received, [{ method: op, params: { path: 'Variables/a.md', expectedHash: 'h1', ...params } }]);
		});
	}

	test('without a set there is no subset key', async () => {
		const calls: [EngineMethod, (g: VariablesGateway) => Promise<unknown>][] = [
			['vars.var.add', g => g.addVariable(ref, undefined, { name: 'VK-a', value: '' })],
			['vars.var.set', g => g.setVariable(ref, undefined, { name: 'VK-a', value: '' })],
			['vars.var.rename', g => g.renameVariable(ref, undefined, 'VK-a', 'VK-b')],
			['vars.var.delete', g => g.deleteVariable(ref, undefined, 'VK-a')],
			['varsets.apply', g => g.apply('Variables/a.md', undefined, {})],
		];
		for (const [op, call] of calls) {
			const { engine, variables } = gateway(op, op === 'varsets.apply' ? applied : written);
			await call(variables);
			assert.ok(!Object.hasOwn(engine.received[0].params as object, 'subset'), op);
		}
	});

	for (const [op, call, params] of CREATES) {
		test(`${op} returns the path of the reply`, async () => {
			const { engine, variables } = gateway(op, { path: 'Variables/new.md', hash: 'n1' });
			assert.deepStrictEqual(await call(variables), new NoteRef('Variables/new.md', 'n1'));
			assert.deepStrictEqual(engine.received, [{ method: op, params }]);
		});
	}

	test('vars.list maps the whole reply', async () => {
		const { engine, variables } = gateway('vars.list', listing);
		assert.deepStrictEqual(await variables.list(), [
			{
				path: 'Variables/a.md', name: 'a', title: 'A', description: 'about', tags: ['api'], hasSets: true,
				sets: [{ index: 0, heading: 'Dev', description: 'd',
					variables: [{ name: 'VK-a', value: 'x' }, { name: 'VK-b', value: { u: '1' } }],
					error: { code: 'vks.bad', params: { name: 'VK-c' } } }],
				error: { code: 'file.first', params: {} },
			},
			{ path: 'Variables/b.md', name: 'b', title: '', description: '', tags: [], hasSets: false, sets: [], error: { code: 'artifact.vars_invalid', params: { path: 'p' } } },
			{ path: 'Variables/c.md', name: 'c', title: '', description: '', tags: [], hasSets: false, sets: [] },
		]);
		assert.deepStrictEqual(engine.received, [{ method: 'vars.list', params: {} }]);
	});

	test('varsets.apply maps the whole reply', async () => {
		const { engine, variables } = gateway('varsets.apply', applied);
		assert.deepStrictEqual(await variables.apply('Variables/a.md', whole, { 'VK-a': '' }), {
			values: { 'VK-a': '1', 'VK-b': ['2'] },
			changes: [
				{ name: 'VK-a', before: '', after: '1', action: 'filled' },
				{ name: 'VK-b', before: 'o', after: ['2'], action: 'overridden' },
				{ name: 'VK-c', before: 'k', after: 'k', action: 'kept' },
			],
		});
		assert.deepStrictEqual(engine.received, [{ method: 'varsets.apply', params: { path: 'Variables/a.md', subset, values: { 'VK-a': '' } } }]);
	});

	test('VariablesFeature builds the gateway on the port', async () => {
		const engine = new FakeEngineClient().on('vars.list', { files: [] });
		assert.deepStrictEqual(await new VariablesFeature().create(engine).list(), []);
		assert.strictEqual(engine.received.length, 1);
	});
});

suite('EngineVariablesGateway guards', () => {
	const refused = async (op: EngineMethod, reply: unknown, call: (g: VariablesGateway) => Promise<unknown>, what: string): Promise<void> => {
		assert.strictEqual(await Rejection.code(call(gateway(op, reply).variables)), 'client.protocol', what);
	};

	test('every field of vars.list', async () => {
		const fields = ['files', 'files.0', ...['path', 'name', 'title', 'description', 'tags', 'tags.0', 'shape', 'subsets', 'subsets.0',
			'subsets.0.index', 'subsets.0.heading', 'subsets.0.description', 'subsets.0.vars', 'subsets.0.vars.0', 'subsets.0.vars.0.name',
			'subsets.0.vars.0.defaultValue', 'subsets.0.vars.1.value', 'subsets.0.varsError', 'subsets.0.varsError.code', 'subsets.0.varsError.params',
			'varsError', 'varsError.code', 'varsError.params', 'error', 'error.code', 'error.params'].map(f => `files.0.${f}`)];
		const list = (g: VariablesGateway): Promise<unknown> => g.list();
		for (const field of fields) {
			// 5 is a good index, so that one gets a text
			await refused('vars.list', WrongField.in(listing, field, field.endsWith('index') ? 'x' : 5), list, field);
		}
		await refused('vars.list', WrongField.in(listing, 'files.0.subsets.0.index', 1.5), list, 'fraction');
		await refused('vars.list', WrongField.in(listing, 'files.0.shape', 'other'), list, 'unknown shape');
		await refused('vars.list', null, list, 'null');
	});

	test('every field of varsets.apply, an unknown action too', async () => {
		const apply = (g: VariablesGateway): Promise<unknown> => g.apply('Variables/a.md', undefined, {});
		for (const field of ['values', 'values.VK-a', 'changes', 'changes.0', 'changes.0.name', 'changes.0.oldValue', 'changes.0.newValue', 'changes.0.action']) {
			await refused('varsets.apply', WrongField.in(applied, field), apply, field);
		}
		await refused('varsets.apply', WrongField.in(applied, 'changes.0.action', 'dropped'), apply, 'unknown action');
		await refused('varsets.apply', null, apply, 'null');
	});

	test('every field of every write', async () => {
		for (const [op, call] of [...EDITS, ...CREATES]) {
			for (const field of ['path', 'hash']) { await refused(op, WrongField.in(written, field), call, `${op} ${field}`); }
			await refused(op, null, call, op);
		}
	});
});

suite('EngineVariablesGateway refusals', () => {
	const nest = (depth: number, wrap: (inner: VariableValue) => VariableValue): VariableValue => {
		let value: VariableValue = 'x';
		for (let i = 0; i < depth; i++) { value = wrap(value); }
		return value;
	};
	const SENDS: readonly [EngineMethod, (g: VariablesGateway, value: VariableValue) => Promise<unknown>][] = [
		['varsets.save', (g, value) => g.saveValues({ ...draft, values: { 'VK-a': value } })],
		['vars.var.add', (g, value) => g.addVariable(ref, undefined, { name: 'VK-a', value })],
		['vars.var.set', (g, value) => g.setVariable(ref, undefined, { name: 'VK-a', value })],
		['varsets.apply', (g, value) => g.apply('Variables/a.md', undefined, { 'VK-a': value })],
	];

	for (const [op, send] of SENDS) {
		test(`${op} sends no value that is too deep`, async () => {
			for (const depth of [200, 100_000]) {
				for (const [kind, value] of [['record', nest(depth, inner => ({ a: inner }))], ['list', nest(depth, inner => [{ a: inner }])]] as const) {
					const { engine, variables } = gateway(op, op === 'varsets.apply' ? applied : written);
					const code = await Rejection.code(send(variables, value));
					assert.deepStrictEqual([code, engine.received.length], ['protocol.parse_error', 0], `${kind} ${depth}`);
				}
			}
		});
	}

	test('a conflict passes on and no edit is sent again', async () => {
		for (const [op, call] of EDITS) {
			const { engine, variables } = gateway(op, new EngineRequestError({ code: 'file.conflict', params: {} }));
			const code = await Rejection.code(call(variables));
			assert.deepStrictEqual([code, engine.received.length], ['file.conflict', 1], op);
		}
	});

	test('a set index is 0 or more', async () => {
		const read = (index: number): Promise<string> => Rejection.code(gateway('vars.list', WrongField.in(listing, 'files.0.subsets.0.index', index)).variables.list());
		assert.deepStrictEqual([await read(-1), await read(0.5), await read(0)], ['client.protocol', 'client.protocol', 'resolved']);
	});
});

suite('EngineVariablesGateway recorded replies', () => {
	test('every case of every op', async () => {
		const calls = Object.fromEntries([...EDITS, ...CREATES].map(([op, call]) => [op, (engine: FakeEngineClient) => call(new EngineVariablesGateway(engine))]));
		const { counts, failures } = await new RecordedReplies({
			...calls,
			'vars.list': engine => new EngineVariablesGateway(engine).list(),
			'varsets.apply': engine => new EngineVariablesGateway(engine).apply('Variables/a.md', undefined, {}),
		}).play();
		assert.deepStrictEqual(failures, []);
		assert.strictEqual(Object.keys(counts).length, 13);
	});
});

suite('EngineVariablesGateway on the real engine', () => {
	let session: EngineSession;
	let variables: VariablesGateway;
	const file = async (at: string): Promise<VariablesFile> => {
		const found = (await variables.list()).find(f => f.path === at);
		assert.ok(found, at);
		return found;
	};
	const put = (name: string, body: string): void => {
		fs.writeFileSync(path.join(session.vault, 'Variables', name), `---\nartifactType: Variables\ntitle: ${name}\n---\n\n${body}`);
	};

	suiteSetup(async function () {
		session = EngineSession.open(this);
		await session.selectVault();
		variables = new EngineVariablesGateway(session.engine);
	});
	suiteTeardown(() => session?.close());

	test('a flat file: create, tags and every variable edit', async () => {
		let at = await variables.createFile('Local dev');
		assert.strictEqual(at.path, 'Variables/local-dev.md');
		at = await variables.setTags(at, ['api']);
		at = await variables.addVariable(at, undefined, { name: 'VK-host', value: 'localhost' });
		at = await variables.addVariable(at, undefined, { name: 'VK-gone', value: 'x' });
		at = await variables.setVariable(at, undefined, { name: 'VK-host', value: { ip: '10.0.0.1' } });
		at = await variables.renameVariable(at, undefined, 'VK-host', 'VK-server');
		await variables.deleteVariable(at, undefined, 'VK-gone');
		assert.deepStrictEqual(await file(at.path), {
			path: at.path, name: 'local-dev', title: 'Local dev', description: '', tags: ['api'], hasSets: false,
			sets: [{ index: 0, heading: '', description: '', variables: [{ name: 'VK-server', value: { ip: '10.0.0.1' } }] }],
		});
	});

	test('sets: add, rename, describe, edit inside and delete', async () => {
		let at = await variables.createFile('Sets');
		at = await variables.addSet(at, 'Dev');
		at = await variables.addSet(at, 'Gone');
		at = await variables.renameSet(at, { index: 0, heading: 'Dev' }, 'Local');
		at = await variables.describeSet(at, { index: 0, heading: 'Local' }, 'My machine');
		at = await variables.addVariable(at, { index: 0, heading: 'Local' }, { name: 'VK-a', value: '1' });
		await variables.deleteSet(at, { index: 1, heading: 'Gone' });
		const read = await file(at.path);
		assert.strictEqual(read.hasSets, true);
		assert.deepStrictEqual(read.sets, [{ index: 0, heading: 'Local', description: 'My machine', variables: [{ name: 'VK-a', value: '1' }] }]);
	});

	test('saved values are read back and applied', async () => {
		const at = await variables.saveValues({ title: 'Saved', description: 'kept', tags: ['t'], values: { 'VK-a': '1', 'VK-b': ['2', '3'] } });
		const read = await file(at.path);
		assert.deepStrictEqual([read.description, read.tags], ['kept', ['t']]);
		assert.deepStrictEqual(read.sets[0]?.variables, [{ name: 'VK-a', value: '1' }, { name: 'VK-b', value: ['2', '3'] }]);
		assert.deepStrictEqual(await variables.apply(at.path, undefined, { 'VK-a': '' }), {
			values: { 'VK-a': '1', 'VK-b': ['2', '3'] },
			changes: [{ name: 'VK-a', before: '', after: '1', action: 'filled' }, { name: 'VK-b', before: '', after: ['2', '3'], action: 'filled' }],
		});
	});

	test('a bad value is an error, not an empty file', async () => {
		put('bad.md', '```yaml VKs\nVK-a: [unclosed\n```\n');
		put('bad-set.md', '## Dev\n\n```yaml VKs\nVK-a: [unclosed\n```\n');
		const bad = await file('Variables/bad.md');
		assert.deepStrictEqual([bad.sets, bad.error?.code], [[], 'vks.unsupported']);
		const set = await file('Variables/bad-set.md');
		assert.deepStrictEqual([set.hasSets, set.sets[0]?.error?.code], [true, 'vks.unsupported']);
	});
});
