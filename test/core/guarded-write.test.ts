import * as assert from 'node:assert';
import type { NoteDraft } from '../../src/core/contracts/note.js';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import type { EngineClient } from '../../src/core/engine/engine-client.js';
import { EngineArtifactGateway } from '../../src/core/gateways/engine-artifact-gateway.js';
import type { ConflictPrompt } from '../../src/core/write/conflict-prompt.js';
import type { ErrorReporter } from '../../src/core/write/error-reporter.js';
import { GuardedCreate, GuardedWrite } from '../../src/core/write/guarded-write.js';
import { NoteRef } from '../../src/core/vault/note-ref.js';
import { FakeEngineClient } from '../../src/testing/fake-engine-client.js';

/**
 * Answers every question the same way and records it.
 *
 * Pattern: Strategy (test double)
 *
 * @example
 * const prompt = new ScriptedPrompt();
 */
class ScriptedPrompt implements ConflictPrompt {
	readonly asked: string[] = [];
	answer = true;
	failure: Error | undefined;

	/** @inheritdoc */
	askReload(file: string): Promise<boolean> {
		return this.ask(`reload:${file}`);
	}

	/** @inheritdoc */
	askOverwrite(file: string): Promise<boolean> {
		return this.ask(`overwrite:${file}`);
	}

	/**
	 * Records one question.
	 *
	 * @param question - What was asked.
	 * @returns The scripted answer.
	 * @example
	 * this.ask('reload:a.md');
	 */
	private ask(question: string): Promise<boolean> {
		this.asked.push(question);
		return this.failure ? Promise.reject(this.failure) : Promise.resolve(this.answer);
	}
}

/**
 * Keeps the reported errors.
 *
 * Pattern: Strategy (test double)
 *
 * @example
 * const errors = new RecordingReporter();
 */
class RecordingReporter implements ErrorReporter {
	readonly codes: string[] = [];

	/** @inheritdoc */
	report(error: EngineRequestError): void {
		this.codes.push(error.data.code);
	}
}

const DRAFT: NoteDraft = { type: 'Invented', title: 'x', description: '', tags: [], properties: {}, blocks: [], layout: { index: true } as NoteDraft['layout'] };
const REF = new NoteRef('Invented/edit.md', 'h0');
const PATH = 'Invented/edit.md';
const err = (code: string, params: Record<string, string> = {}) => new EngineRequestError({ code, params });

suite('GuardedWrite and GuardedCreate', () => {
	let engine: FakeEngineClient;
	let artifacts: EngineArtifactGateway;
	let prompt: ScriptedPrompt;
	let errors: RecordingReporter;
	let guard: GuardedWrite;
	let creation: GuardedCreate;
	let reloads: number;
	const reload = () => { reloads++; };
	const kinds = () => Promise.reject(new Error('not read'));
	const sent = () => engine.received.map(request => request.method);
	const update = () => guard.run(() => artifacts.update(REF, DRAFT), reload);
	const create = (again?: () => unknown) => creation.create(PATH, DRAFT, again);
	const params = (index: number) => engine.received[index]?.params as { path: string; expectedHash: string; model: unknown };

	setup(() => {
		engine = new FakeEngineClient();
		artifacts = new EngineArtifactGateway(engine, kinds);
		prompt = new ScriptedPrompt();
		errors = new RecordingReporter();
		guard = new GuardedWrite(prompt, errors);
		creation = new GuardedCreate(artifacts, prompt, errors);
		reloads = 0;
	});

	test('a write that works is sent once', async () => {
		engine.on('artifact.update', { path: PATH, hash: 'h1' });
		assert.deepStrictEqual(await update(), { written: true, value: new NoteRef(PATH, 'h1') });
		assert.deepStrictEqual(sent(), ['artifact.update']);
		assert.deepStrictEqual([prompt.asked, errors.codes, reloads], [[], [], 0]);
	});

	test('a delete that worked is written', async () => {
		engine.on('artifact.delete', { path: PATH });
		assert.deepStrictEqual(await guard.run(() => artifacts.delete(REF)), { written: true, value: undefined });
	});

	test('a conflict asks to reload, reloads once and never re-sends', async () => {
		engine.on('artifact.update', err('file.conflict', { path: PATH, expected: 'h0', actual: 'a6' }));
		assert.deepStrictEqual(await update(), { written: false });
		assert.deepStrictEqual(prompt.asked, ['reload:edit.md']);
		assert.deepStrictEqual([reloads, errors.codes], [1, []]);
		assert.deepStrictEqual(sent(), ['artifact.update']);
	});

	test('a declined reload does not reload', async () => {
		prompt.answer = false;
		engine.on('artifact.update', err('file.conflict', { path: PATH }));
		assert.deepStrictEqual(await update(), { written: false });
		assert.deepStrictEqual([reloads, sent()], [0, ['artifact.update']]);
	});

	test('a conflict without path still asks', async () => {
		engine.on('artifact.update', err('file.conflict'));
		await update();
		assert.deepStrictEqual(prompt.asked, ['reload:']);
	});

	test('a conflict without reload is reported', async () => {
		engine.on('artifact.update', err('file.conflict', { path: PATH }));
		assert.deepStrictEqual(await guard.run(() => artifacts.update(REF, DRAFT)), { written: false });
		assert.deepStrictEqual([prompt.asked, errors.codes], [[], ['file.conflict']]);
	});

	test('reload is awaited and its rejection comes out', async () => {
		const failure = new Error('reload');
		engine.on('artifact.update', err('file.conflict', { path: PATH }));
		const run = guard.run(() => artifacts.update(REF, DRAFT), () => Promise.reject(failure));
		await assert.rejects(run, error => error === failure);
	});

	test('a rejecting prompt comes out', async () => {
		prompt.failure = new Error('prompt');
		engine.on('artifact.update', err('file.conflict', { path: PATH }));
		await assert.rejects(update(), error => error === prompt.failure);
		assert.strictEqual(reloads, 0);
	});

	test('file.exists in run is reported, not asked, even with a reload', async () => {
		engine.on('varsets.save', err('file.exists', { path: 'Invented/a.md', actual: 'z' }));
		assert.deepStrictEqual(await guard.run(() => engine.request('varsets.save', { title: 't' }), reload), { written: false });
		assert.deepStrictEqual([prompt.asked, errors.codes, reloads], [[], ['file.exists'], 0]);
		assert.deepStrictEqual(sent(), ['varsets.save']);
	});

	test('another engine error is reported', async () => {
		engine.on('artifact.update', err('vars.var_not_found', { name: 'VK-x' }));
		assert.deepStrictEqual(await update(), { written: false });
		assert.deepStrictEqual([prompt.asked, errors.codes], [[], ['vars.var_not_found']]);
	});

	test('run rethrows what is no engine error', async () => {
		const failure = new Error('boom');
		await assert.rejects(guard.run(() => Promise.reject(failure), reload), error => error === failure);
		assert.deepStrictEqual([prompt.asked, errors.codes], [[], []]);
	});

	test('a create that works is sent once', async () => {
		engine.on('artifact.create', { path: PATH, hash: 'h1' });
		assert.deepStrictEqual(await create(), { written: true, value: new NoteRef(PATH, 'h1') });
		assert.deepStrictEqual(sent(), ['artifact.create']);
	});

	test('a file.exists that names another file is reported, never asked about', async () => {
		for (const path of ['Invented/sub/edit.md', 'Other/edit.md', 'Invented/other.md', '']) {
			engine = new FakeEngineClient().on('artifact.create', err('file.exists', { path, actual: 'h1' }));
			const reporter = new RecordingReporter();
			const made = new GuardedCreate(new EngineArtifactGateway(engine, kinds), prompt, reporter).create(PATH, DRAFT, reload);
			assert.deepStrictEqual(await made, { written: false }, path);
			assert.deepStrictEqual([prompt.asked, reporter.codes, sent()], [[], ['file.exists'], ['artifact.create']], path);
		}
	});

	test('the same name in another Unicode form is the same file', async () => {
		engine.on('artifact.create', err('file.exists', { path: 'Invented/e\u0301.md', actual: 'h1' })).on('artifact.update', { path: 'Invented/e\u0301.md', hash: 'h2' });
		assert.strictEqual((await creation.create('Invented/\u00c9.md', DRAFT)).written, true);
		assert.strictEqual(params(1).path, 'Invented/e\u0301.md');
	});

	test('Overwrite updates the file the engine named with its hash and the same model', async () => {
		engine.on('artifact.create', err('file.exists', { path: 'Invented/Edit.md', actual: 'a6' }))
			.on('artifact.update', { path: 'Invented/Edit.md', hash: 'h1' });
		assert.deepStrictEqual(await create(), { written: true, value: new NoteRef('Invented/Edit.md', 'h1') });
		assert.deepStrictEqual(prompt.asked, ['overwrite:Edit.md']);
		assert.deepStrictEqual(sent(), ['artifact.create', 'artifact.update']);
		assert.deepStrictEqual(params(1), { path: 'Invented/Edit.md', expectedHash: 'a6', model: params(0).model });
	});

	test('a declined Overwrite sends nothing more', async () => {
		prompt.answer = false;
		engine.on('artifact.create', err('file.exists', { path: PATH, actual: 'a6' }));
		assert.deepStrictEqual(await create(), { written: false });
		assert.deepStrictEqual([sent(), errors.codes], [['artifact.create'], []]);
	});

	test('file.exists without path updates the path asked for', async () => {
		engine.on('artifact.create', err('file.exists', { actual: 'a6' })).on('artifact.update', { path: PATH, hash: 'h1' });
		await create();
		assert.strictEqual(params(1).path, PATH);
	});

	for (const [name, hash] of [['missing', {}], ['empty', { actual: '' }]] as const) {
		test(`file.exists with a ${name} hash is reported, never asked, never updated`, async () => {
			engine.on('artifact.create', err('file.exists', { path: PATH, ...hash }));
			assert.deepStrictEqual(await create(reload), { written: false });
			assert.deepStrictEqual([prompt.asked, errors.codes], [[], ['file.exists']]);
			assert.deepStrictEqual(sent(), ['artifact.create']);
		});
	}

	test('an update after Overwrite that conflicts asks to reload and stops', async () => {
		engine.on('artifact.create', err('file.exists', { path: PATH, actual: 'a6' }))
			.on('artifact.update', err('file.conflict', { path: PATH, actual: 'b7' }));
		assert.deepStrictEqual(await create(reload), { written: false });
		assert.deepStrictEqual(prompt.asked, ['overwrite:edit.md', 'reload:edit.md']);
		assert.strictEqual(reloads, 1);
		assert.deepStrictEqual(sent(), ['artifact.create', 'artifact.update']);
	});

	test('a create refused with file.conflict that carries a hash never overwrites', async () => {
		engine.on('artifact.create', err('file.conflict', { path: PATH, actual: 'a6' }));
		assert.deepStrictEqual(await create(reload), { written: false });
		assert.deepStrictEqual(prompt.asked, ['reload:edit.md']);
		assert.deepStrictEqual(sent(), ['artifact.create']);
	});

	test('a create that rejects with no engine error rethrows the same object', async () => {
		const failure = new Error('boom');
		const broken: EngineClient = { request: () => Promise.reject(failure) };
		const made = new GuardedCreate(new EngineArtifactGateway(broken, kinds), prompt, errors).create(PATH, DRAFT, reload);
		await assert.rejects(made, error => error === failure);
		assert.deepStrictEqual([prompt.asked, errors.codes], [[], []]);
	});
});
