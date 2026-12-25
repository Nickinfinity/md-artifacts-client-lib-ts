import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { VariableValues } from '../../../src/core/contracts/note.js';
import { EngineRequestError } from '../../../src/core/contracts/request-error.js';
import { EngineRenderGateway } from '../../../src/core/features/rendering/engine-render-gateway.js';
import type { FileTarget, RenderGateway } from '../../../src/core/features/rendering/rendering-gateway.js';
import { RenderingFeature } from '../../../src/core/features/rendering/rendering-feature.js';
import { FakeEngineClient } from '../../../src/testing/fake-engine-client.js';
import type { EngineMethod } from '../../../src/core/engine/ops.js';
import { EngineSession } from '../../support/engine-session.js';
import { RecordedReplies } from '../../support/recorded-replies.js';
import { Rejection } from '../../support/rejection.js';
import { TempFolder } from '../../support/temp-folder.js';
import { WrongField } from '../../support/wrong-field.js';

const warning = { code: 'render.unknown_var', params: { line: '1', name: 'VK-b' } };
const rendered = { output: 'echo 1', warnings: [warning], containsEscape: true };
const written = { path: 'src/B.tsx', hash: 'ab', warnings: [warning], containsEscape: true };
const block = { heading: 'H', description: 'D', language: 'tsx', code: 'x', vars: [{ name: 'VK-a', value: ['1'] }] };
const prefilled = {
	artifactType: 'Invented', title: 'T', description: 'D', tags: ['t'], extension: 'tsx', provider: 'p', model: 'm',
	version: 'v', env: 'e', target: 'g', blocks: [block],
};
const target: FileTarget = { workspaceRoot: '/w', folder: 'src', fileName: 'B.tsx' };

type Call = (gateway: RenderGateway) => Promise<unknown>;
const calls: Record<'artifact.render' | 'artifact.write_file' | 'artifact.prefill' | 'render.text', { reply: object; call: Call }> = {
	'artifact.render': { reply: rendered, call: g => g.note('a.md', { code: 'c', values: {} }) },
	'render.text': { reply: rendered, call: g => g.text('t', {}) },
	'artifact.write_file': { reply: written, call: g => g.writeFile('a.md', target, { values: {} }) },
	'artifact.prefill': { reply: prefilled, call: g => g.draftFrom({ from: 'selection', type: 'Invented', text: 'x' }) },
};
const on = (method: EngineMethod, reply: unknown): { engine: FakeEngineClient; gateway: RenderGateway } => {
	const engine = new FakeEngineClient().on(method, reply);
	return { engine, gateway: new EngineRenderGateway(engine) };
};
const sent = async (method: keyof typeof calls, call: Call = calls[method].call): Promise<unknown> => {
	const { engine, gateway } = on(method, calls[method].reply);
	await call(gateway);
	return engine.received;
};

suite('EngineRenderGateway', () => {
	test('note: exact params, with and without a block', async () => {
		assert.deepStrictEqual(await sent('artifact.render', g => g.note('a.md', { code: 'c', values: { 'VK-a': '1' } })),
			[{ method: 'artifact.render', params: { path: 'a.md', code: 'c', values: { 'VK-a': '1' } } }]);
		assert.deepStrictEqual(await sent('artifact.render', g => g.note('a.md', { code: 'c', values: {}, block: 0 })),
			[{ method: 'artifact.render', params: { path: 'a.md', block: 0, code: 'c', values: {} } }]);
	});
	test('text: exact params', async () => {
		assert.deepStrictEqual(await sent('render.text', g => g.text('<VK-a>', { 'VK-a': ['1'] })),
			[{ method: 'render.text', params: { text: '<VK-a>', values: { 'VK-a': ['1'] } } }]);
	});
	test('writeFile: no known hash sends no expectedHash, a known one sends it; fileName and destDir in their own keys', async () => {
		const params = { path: 'a.md', values: { 'VK-a': '1' }, workspaceRoot: '/w', destDir: 'src', fileName: 'B.tsx' };
		assert.deepStrictEqual(await sent('artifact.write_file', g => g.writeFile('a.md', target, { values: { 'VK-a': '1' } })),
			[{ method: 'artifact.write_file', params }]);
		assert.deepStrictEqual(await sent('artifact.write_file', g => g.writeFile('a.md', { ...target, replaces: 'ab' }, { values: { 'VK-a': '1' }, block: 2 })),
			[{ method: 'artifact.write_file', params: { ...params, block: 2, expectedHash: 'ab' } }]);
	});
	test('draftFrom: exact params', async () => {
		assert.deepStrictEqual(await sent('artifact.prefill', g => g.draftFrom({ from: 'file', type: 'Invented', text: 'x', languageId: 'l', fileName: 'f' })),
			[{ method: 'artifact.prefill', params: { source: 'file', type: 'Invented', text: 'x', languageId: 'l', fileName: 'f' } }]);
		assert.deepStrictEqual(await sent('artifact.prefill'),
			[{ method: 'artifact.prefill', params: { source: 'selection', type: 'Invented', text: 'x' } }]);
	});

	test('note and text: the whole result, with warnings and containsEscape', async () => {
		for (const method of ['artifact.render', 'render.text'] as const) {
			assert.deepStrictEqual(await calls[method].call(on(method, rendered).gateway), { text: 'echo 1', warnings: [warning], containsEscape: true });
			assert.deepStrictEqual(await calls[method].call(on(method, { ...rendered, containsEscape: false }).gateway), { text: 'echo 1', warnings: [warning], containsEscape: false });
		}
	});
	test('writeFile: the whole file, with warnings and containsEscape; block is asserted with the params', async () => {
		assert.deepStrictEqual(await calls['artifact.write_file'].call(on('artifact.write_file', written).gateway),
			{ path: 'src/B.tsx', warnings: [warning], containsEscape: true });
	});
	test('draftFrom: the whole draft', async () => {
		assert.deepStrictEqual(await calls['artifact.prefill'].call(on('artifact.prefill', prefilled).gateway), {
			type: 'Invented', title: 'T', description: 'D', tags: ['t'],
			properties: { extension: 'tsx', provider: 'p', model: 'm', version: 'v', env: 'e', target: 'g' },
			blocks: [{ heading: 'H', description: 'D', language: 'tsx', code: 'x', variables: [{ name: 'VK-a', value: ['1'] }] }],
		});
	});
	test('draftFrom: what the reply leaves out is empty', async () => {
		assert.deepStrictEqual(await calls['artifact.prefill'].call(on('artifact.prefill', { artifactType: 'Invented', blocks: [{}] }).gateway), {
			type: 'Invented', title: '', description: '', tags: [], properties: {},
			blocks: [{ heading: '', description: '', language: '', code: '', variables: [] }],
		});
	});

	const resultFields = ['warnings', 'warnings.0', 'warnings.0.code', 'warnings.0.params', 'warnings.0.params.line', 'containsEscape'];
	const guarded: Record<keyof typeof calls, readonly string[]> = {
		'artifact.render': ['output', ...resultFields],
		'render.text': ['output', ...resultFields],
		'artifact.write_file': ['path', 'hash', ...resultFields],
		'artifact.prefill': ['artifactType', 'title', 'description', 'tags', 'extension', 'provider', 'model', 'version', 'env', 'target',
			'blocks', 'blocks.0', 'blocks.0.heading', 'blocks.0.description', 'blocks.0.language', 'blocks.0.code', 'blocks.0.vars',
			'blocks.0.vars.0', 'blocks.0.vars.0.name', 'blocks.0.vars.0.value'],
	};
	for (const method of Object.keys(guarded) as (keyof typeof calls)[]) {
		test(`${method}: every guarded field of a wrong type gives client.protocol`, async () => {
			const { reply, call } = calls[method];
			for (const field of guarded[method]) {
				assert.strictEqual(await Rejection.code(call(on(method, WrongField.in(reply, field)).gateway)), 'client.protocol', field);
			}
			for (const other of [null, 'x', []]) {
				assert.strictEqual(await Rejection.code(call(on(method, other).gateway)), 'client.protocol', String(other));
			}
		});
	}
	test('containsEscape that would reach a terminal: missing or not a boolean is client.protocol, never false', async () => {
		for (const method of ['artifact.render', 'render.text', 'artifact.write_file'] as const) {
			const { reply, call } = calls[method];
			for (const value of [undefined, null, 0, '', 'false']) {
				assert.strictEqual(await Rejection.code(call(on(method, WrongField.in(reply, 'containsEscape', value)).gateway)), 'client.protocol', `${method} ${String(value)}`);
			}
		}
	});
	test('values too deep are refused before anything is sent', async () => {
		for (const levels of [200, 100_000]) {
			let record: unknown = '1';
			let list: unknown = '1';
			for (let i = 0; i < levels; i++) { record = { a: record }; list = [{ a: list }]; }
			for (const [shape, deep] of Object.entries({ record, list })) {
				const values = { 'VK-a': deep } as VariableValues;
				const sends: Record<string, Call> = {
					note: g => g.note('a.md', { code: 'c', values }),
					text: g => g.text('t', values),
					writeFile: g => g.writeFile('a.md', target, { values }),
				};
				for (const [name, call] of Object.entries(sends)) {
					const engine = new FakeEngineClient();
					const at = `${name} ${shape} ${levels}`;
					assert.strictEqual(await Rejection.code(call(new EngineRenderGateway(engine))), 'protocol.parse_error', at);
					assert.strictEqual(engine.received.length, 0, at);
				}
			}
		}
	});
	test('draftFrom: a draft has one block; none or two are refused', async () => {
		const codes: string[] = [];
		for (const blocks of [[], [block, block], [block]]) {
			codes.push(await Rejection.code(calls['artifact.prefill'].call(on('artifact.prefill', { ...prefilled, blocks }).gateway)));
		}
		assert.deepStrictEqual(codes, ['client.protocol', 'client.protocol', 'resolved']);
	});
	test('file.exists, before a second write: one request, the error passes, actual is never retried', async () => {
		const error = new EngineRequestError({ code: 'file.exists', params: { actual: 'ab' } });
		const { engine, gateway } = on('artifact.write_file', error);
		await assert.rejects(calls['artifact.write_file'].call(gateway), e => e === error);
		assert.strictEqual(engine.received.length, 1);
	});
	test('RenderingFeature: the gateway sends through the port', async () => {
		const operations: string[] = [];
		const gateway = new RenderingFeature().create({ request: async operation => { operations.push(operation); return rendered; } });
		assert.deepStrictEqual(operations, []);
		await gateway.text('t', {});
		assert.deepStrictEqual(operations, ['render.text']);
	});
	test('every recorded case maps or passes its code on', async () => {
		const played = await new RecordedReplies(Object.fromEntries(Object.entries(calls)
			.map(([method, { call }]) => [method, (engine: FakeEngineClient) => call(new EngineRenderGateway(engine))]))).play();
		assert.deepStrictEqual(played.failures, []);
		assert.strictEqual(Object.keys(played.counts).length, 4);
	});
});

suite('EngineRenderGateway session', () => {
	let session: EngineSession | undefined;
	let workspace: TempFolder;
	let gateway: RenderGateway;
	suiteSetup(async function () {
		session = EngineSession.open(this);
		workspace = new TempFolder();
		await session.selectVault();
		const note = (type: string, file: string, code: string): void => {
			const folder = path.join(session!.vault, type === 'Template' ? 'Templates' : 'Snippets');
			fs.mkdirSync(folder, { recursive: true });
			fs.writeFileSync(path.join(folder, file), `---\nartifactType: ${type}\ntitle: Button\nextension: tsx\n---\n\n\`\`\`tsx\n${code}\n\`\`\`\n`);
		};
		note('Template', 'component.md', 'const a = "<VK-a>";');
		gateway = new RenderingFeature().create({ request: (operation, params) => session!.engine.request(operation as EngineMethod, params as never) });
	});
	suiteTeardown(() => { session?.close(); workspace?.remove(); });

	test('renders a note and a text', async () => {
		assert.deepStrictEqual(await gateway.note('Templates/component.md', { code: 'echo <VK-a>', values: { 'VK-a': '1' } }),
			{ text: 'echo 1', warnings: [], containsEscape: false });
		const escaped = await gateway.text('\u001b[1m', {});
		assert.strictEqual(escaped.containsEscape, true);
		const open = await gateway.text('<VK-b>', {});
		assert.deepStrictEqual([open.text, open.warnings], ['<VK-b>', [{ code: 'render.unknown_var', params: { line: '1', name: 'VK-b' } }]]);
	});
	test('a value too deep for a variable gets the answer of the engine, and the session lives', async () => {
		for (const levels of [7, 99]) {
			let value: unknown = '1';
			for (let i = 0; i < levels; i++) { value = { a: value }; }
			const refused = await Rejection.data(gateway.text('<VK-a>', { 'VK-a': value } as VariableValues));
			assert.deepStrictEqual([refused?.code, refused?.params['var']], ['vks.limit', 'VK-a'], String(levels));
		}
		assert.strictEqual((await gateway.text('a', {})).text, 'a');
	});
	test('writes a file, refuses to overwrite it without its hash, then replaces it', async () => {
		const to: FileTarget = { workspaceRoot: workspace.root, folder: 'out', fileName: 'B.tsx' };
		const file = path.join(workspace.root, 'out', 'B.tsx');
		assert.deepStrictEqual(await gateway.writeFile('Templates/component.md', to, { values: { 'VK-a': '1' } }),
			{ path: 'out/B.tsx', warnings: [], containsEscape: false });
		assert.strictEqual(fs.readFileSync(file, 'utf8'), 'const a = "1";');
		const refused = await Rejection.data(gateway.writeFile('Templates/component.md', to, { values: { 'VK-a': '2' } }));
		assert.strictEqual(refused?.code, 'file.exists');
		assert.strictEqual(fs.readFileSync(file, 'utf8'), 'const a = "1";');
		await gateway.writeFile('Templates/component.md', { ...to, replaces: refused.params['actual'] }, { values: { 'VK-a': '2' } });
		assert.strictEqual(fs.readFileSync(file, 'utf8'), 'const a = "2";');
	});
	test('drafts a note from a selection', async () => {
		const draft = await gateway.draftFrom({ from: 'selection', type: 'Snippet', text: 'const x = 1;', languageId: 'typescriptreact' });
		assert.deepStrictEqual(draft, {
			type: 'Snippet', title: '', description: '', tags: [], properties: {},
			blocks: [{ heading: '', description: '', language: 'tsx', code: 'const x = 1;', variables: [] }],
		});
	});
});
