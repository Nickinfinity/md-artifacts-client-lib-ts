import * as assert from 'node:assert';
import { setTimeout as sleep } from 'node:timers/promises';
import * as vscode from 'vscode';
import { SessionVault } from '../../src/core/vault/session-vault.js';
import { VaultWatcher } from '../../src/vscode/vault-watcher.js';

/** Longer than the quiet time of the watcher, so a waiting call has been made. */
const SETTLED = 300;

/**
 * A file watcher whose events the test fires itself.
 *
 * Pattern: Adapter (test double)
 *
 * @example
 * const files = new FakeFiles(pattern);
 */
class FakeFiles implements vscode.FileSystemWatcher {
	readonly ignoreCreateEvents = false;
	readonly ignoreChangeEvents = false;
	readonly ignoreDeleteEvents = false;
	readonly created = new vscode.EventEmitter<vscode.Uri>();
	readonly changed = new vscode.EventEmitter<vscode.Uri>();
	readonly deleted = new vscode.EventEmitter<vscode.Uri>();
	readonly onDidCreate = this.created.event;
	readonly onDidChange = this.changed.event;
	readonly onDidDelete = this.deleted.event;
	disposed = false;

	/**
	 * Keeps what was asked for.
	 *
	 * @param pattern - The pattern the watcher was opened with.
	 * @example
	 * new FakeFiles(pattern);
	 */
	constructor(readonly pattern: vscode.GlobPattern) { }

	/**
	 * Notes that it was closed.
	 *
	 * @example
	 * files.dispose();
	 */
	dispose(): void {
		this.disposed = true;
	}
}

suite('VaultWatcher', () => {
	const note = vscode.Uri.file('/v/one/a.md');
	let session: SessionVault;
	let opened: FakeFiles[];
	let watcher: VaultWatcher | undefined;
	let calls: number[];

	/**
	 * Opens a fake file watcher and keeps it.
	 *
	 * @param pattern - What the watcher asked for.
	 * @returns The fake.
	 * @example
	 * new VaultWatcher(session, open);
	 */
	const open = (pattern: vscode.GlobPattern): FakeFiles => {
		const files = new FakeFiles(pattern);
		opened.push(files);
		return files;
	};

	/**
	 * Selects a vault, watches it and waits for the call that the selection itself is.
	 *
	 * @returns The fake file watcher of the vault.
	 * @example
	 * const files = await started();
	 */
	const started = async (): Promise<FakeFiles> => {
		session.select('/v/one');
		watcher = new VaultWatcher(session, open);
		watcher!.onChange(() => { calls.push(Date.now()); });
		await sleep(SETTLED);
		assert.strictEqual(calls.length, 1, 'the vault already selected is one change');
		calls = [];
		return opened[0]!;
	};

	/**
	 * Says where a pattern looks.
	 *
	 * @param files - The fake that holds the pattern.
	 * @returns The folder and the glob.
	 * @example
	 * asked(opened[0]!);
	 */
	const asked = (files: FakeFiles): [string, string] => {
		const pattern = files.pattern as vscode.RelativePattern;
		return [pattern.baseUri.fsPath, pattern.pattern];
	};

	setup(() => {
		session = new SessionVault();
		watcher = undefined;
		opened = [];
		calls = [];
	});
	teardown(() => { watcher?.dispose(); });

	test('asks for the notes under the vault selected before or after construction', () => {
		session.select('/v/one');
		watcher = new VaultWatcher(session, open);
		session.select('/v/two');
		assert.deepStrictEqual(opened.map(asked), [['/v/one', '**/*.md'], ['/v/two', '**/*.md']]);
	});

	for (const event of ['created', 'changed', 'deleted'] as const) {
		test(`a note ${event} calls a listener once, without a payload`, async () => {
			const files = await started();
			const payloads: unknown[] = [];
			watcher!.onChange(payload => { payloads.push(payload); });
			files[event].fire(note);
			await sleep(SETTLED);
			assert.strictEqual(calls.length, 1);
			assert.deepStrictEqual(payloads, [undefined]);
		});
	}

	test('two events 100 ms apart are one call, 150 ms after the second', async () => {
		const files = await started();
		files.created.fire(note);
		await sleep(100);
		const second = Date.now();
		files.changed.fire(note);
		await sleep(SETTLED);
		assert.strictEqual(calls.length, 1);
		const waited = calls[0]! - second;
		// a timer may fire a millisecond or so early by the wall clock
		assert.ok(waited >= 140, `told ${waited} ms after the second event`);
	});

	test('another vault disposes the old file watcher and is one call', async () => {
		const files = await started();
		session.select('/v/two');
		await sleep(SETTLED);
		assert.strictEqual(files.disposed, true);
		assert.strictEqual(opened[1]!.disposed, false);
		assert.strictEqual(calls.length, 1);
	});

	test('no vault disposes the file watcher and is no call of its own', async () => {
		const files = await started();
		session.select(undefined);
		await sleep(SETTLED);
		assert.strictEqual(files.disposed, true);
		assert.strictEqual(opened.length, 1);
		assert.strictEqual(calls.length, 0);
	});

	test('a change that waits is still told when the vault is deselected', async () => {
		const files = await started();
		files.changed.fire(note);
		session.select(undefined);
		await sleep(SETTLED);
		assert.strictEqual(calls.length, 1);
	});

	test('a listener that throws stops no other', async () => {
		const files = await started();
		let later = 0;
		watcher!.onChange(() => { throw new Error('listener of the test'); });
		watcher!.onChange(() => { later++; });
		files.changed.fire(note);
		await sleep(SETTLED);
		assert.strictEqual(later, 1);
	});

	test('after dispose nothing waits, nothing is watched and a new vault opens none', async () => {
		const files = await started();
		files.changed.fire(note);
		watcher!.dispose();
		session.select('/v/two');
		await sleep(SETTLED);
		assert.strictEqual(calls.length, 0);
		assert.strictEqual(files.disposed, true);
		assert.strictEqual(opened.length, 1);
	});

	test('without a second parameter it opens the watcher of VS Code, with the pattern alone', () => {
		const real = vscode.workspace.createFileSystemWatcher;
		const given: unknown[][] = [];
		Object.assign(vscode.workspace, {
			createFileSystemWatcher: (...args: [vscode.GlobPattern]) => {
				given.push(args);
				return open(args[0]);
			},
		});
		try {
			session.select('/v/one');
			watcher = new VaultWatcher(session);
		} finally {
			Object.assign(vscode.workspace, { createFileSystemWatcher: real });
		}
		assert.strictEqual(given.length, 1);
		assert.strictEqual(given[0]!.length, 1);
		assert.deepStrictEqual(asked(opened[0]!), ['/v/one', '**/*.md']);
	});
});
