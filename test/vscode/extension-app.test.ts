import * as assert from 'node:assert/strict';
import type * as vscode from 'vscode';
import { ExtensionApp } from '../../src/vscode/extension-app.js';

/** The steps of an activation. */
type Step = 'build' | 'register' | 'start';

/**
 * An app of two parts that records what happens to it.
 *
 * Pattern: Template Method (test double)
 *
 * @example
 * const app = new RecordingApp('start');
 */
class RecordingApp extends ExtensionApp<string> {
	readonly calls: string[] = [];
	readonly stepError = new Error('step');

	/**
	 * Takes what must fail.
	 *
	 * @param failing - The step that throws, if any.
	 * @param broken - The names of the parts that fail to close.
	 * @example
	 * new RecordingApp('build', ['first']);
	 */
	constructor(private readonly failing?: Step, private readonly broken: readonly string[] = []) {
		super();
	}

	/**
	 * Owns a new part.
	 *
	 * @param name - Its name in the record.
	 * @returns The part, and what `own` gave back.
	 * @example
	 * app.make('first');
	 */
	make(name: string): { part: vscode.Disposable; owned: vscode.Disposable } {
		const part = {
			/**
			 * Records the close, and fails when told to.
			 *
			 * @example
			 * part.dispose();
			 */
			dispose: (): void => {
				this.calls.push(`close ${name}`);
				if (this.broken.includes(name)) { throw new Error(name); }
			},
		};
		return { part, owned: this.own(part) };
	}

	/** @inheritdoc */
	protected build(): string {
		this.make('first');
		this.make('second');
		this.step('build');
		return 'parts';
	}

	/** @inheritdoc */
	protected register(parts: string): void {
		this.step('register', parts);
	}

	/** @inheritdoc */
	protected async start(parts: string): Promise<void> {
		await Promise.resolve();
		this.step('start', parts);
	}

	/**
	 * Records a step, and fails when it is the one.
	 *
	 * @param name - The step.
	 * @param parts - What it got.
	 * @example
	 * this.step('build');
	 */
	private step(name: Step, parts?: string): void {
		this.calls.push(parts === undefined ? name : `${name} ${parts}`);
		if (this.failing === name) { throw this.stepError; }
	}
}

suite('ExtensionApp', () => {
	const closed = ['close second', 'close first'];

	test('runs build, register, start', async () => {
		const app = new RecordingApp();
		await app.activate();
		assert.deepEqual(app.calls, ['build', 'register parts', 'start parts']);
	});

	test('closes the last part first, and once', async () => {
		const app = new RecordingApp();
		await app.activate();
		app.calls.length = 0;
		app.dispose();
		app.dispose();
		assert.deepEqual(app.calls, closed);
	});

	for (const failing of ['build', 'register', 'start'] as const) {
		test(`a failure in ${failing} closes what was built and rejects with it`, async () => {
			const app = new RecordingApp(failing);
			await assert.rejects(app.activate(), error => error === app.stepError);
			assert.deepEqual(app.calls.slice(-2), closed);
			app.dispose();
			assert.equal(app.calls.filter(call => call.startsWith('close')).length, 2);
		});

		test(`the error of ${failing} comes back when a part then fails to close`, async () => {
			const app = new RecordingApp(failing, ['first', 'second']);
			await assert.rejects(app.activate(), error => error === app.stepError);
			assert.deepEqual(app.calls.slice(-2), closed);
		});
	}

	test('a part that fails to close stops no other, and the last error comes out', async () => {
		const app = new RecordingApp(undefined, ['second', 'first']);
		await app.activate();
		app.calls.length = 0;
		assert.throws(() => app.dispose(), { message: 'first' });
		assert.deepEqual(app.calls, closed);
	});

	test('a part made after a dispose that threw is closed at once', () => {
		const app = new RecordingApp(undefined, ['first']);
		app.make('first');
		assert.throws(() => app.dispose(), { message: 'first' });
		app.make('late');
		assert.deepEqual(app.calls, ['close first', 'close late']);
	});

	test('own returns the same part', () => {
		const { part, owned } = new RecordingApp().make('one');
		assert.equal(owned, part);
	});

	test('a part made after dispose, while the activation runs, is closed at once', async () => {
		const app = new RecordingApp();
		const running = app.activate();
		app.dispose();
		app.calls.length = 0;
		const { part, owned } = app.make('late');
		assert.deepEqual(app.calls, ['close late']);
		assert.equal(owned, part);
		await running;
	});
});
