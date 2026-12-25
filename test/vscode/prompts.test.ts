import * as assert from 'node:assert';
import * as vscode from 'vscode';
import { ModalConflictPrompt } from '../../src/vscode/modal-conflict-prompt.js';
import { OutputChannelLog } from '../../src/vscode/output-channel-log.js';
import type { ConfirmPrompt, ConfirmQuestion } from '../../src/vscode/ports.js';
import { VsConfirmPrompt } from '../../src/vscode/vs-confirm-prompt.js';
import { VsNotifier } from '../../src/vscode/vs-notifier.js';

/**
 * Answers every question the same way and keeps what was asked.
 *
 * Pattern: Test Double (spy)
 *
 * @example
 * const spy = new SpyConfirm(false);
 */
class SpyConfirm implements ConfirmPrompt {
	readonly asked: ConfirmQuestion[] = [];

	/**
	 * Takes the answer.
	 *
	 * @param answer - What every question gets.
	 * @example
	 * new SpyConfirm(true);
	 */
	constructor(private readonly answer: boolean) {}

	/** @inheritdoc */
	ask(question: ConfirmQuestion): Promise<boolean> {
		this.asked.push(question);
		return Promise.resolve(this.answer);
	}
}

/**
 * Stands in for an output channel and keeps what reached it.
 *
 * Pattern: Test Double (fake)
 *
 * @example
 * const channel = new FakeChannel();
 */
class FakeChannel {
	readonly lines: string[] = [];
	closed = false;

	/**
	 * Takes a line, or refuses it as a closed channel does.
	 *
	 * @param line - The line.
	 * @example
	 * channel.appendLine('a');
	 */
	appendLine(line: string): void {
		if (this.closed) { throw new Error('Channel has been closed'); }
		this.lines.push(line);
	}

	/**
	 * Closes the channel.
	 *
	 * @example
	 * channel.dispose();
	 */
	dispose(): void { this.closed = true; }
}

/**
 * Runs a body with functions of `vscode.window` replaced, and puts them back.
 *
 * @param fakes - The replacements.
 * @param body - What runs meanwhile.
 * @returns When the body is done.
 * @example
 * await withWindow({ showErrorMessage: async () => undefined }, async () => {});
 */
async function withWindow(fakes: Record<string, unknown>, body: () => unknown): Promise<void> {
	const window = vscode.window as unknown as Record<string, unknown>;
	const originals = Object.fromEntries(Object.keys(fakes).map(key => [key, window[key]]));
	Object.assign(window, fakes);
	try { await body(); } finally { Object.assign(window, originals); }
}

const LEVELS = [['error', 'showErrorMessage'], ['warning', 'showWarningMessage'], ['info', 'showInformationMessage']] as const;
const HOSTILE_NAME = `a\nb\u202E${'x'.repeat(10_000)}`;

suite('ModalConflictPrompt', () => {
	test('asks to reload, and a no is false', async () => {
		const spy = new SpyConfirm(false);
		assert.strictEqual(await new ModalConflictPrompt(spy).askReload('a.md'), false);
		assert.deepStrictEqual(spy.asked, [{ message: '"a.md" changed on disk since it was opened.', action: 'Reload' }]);
	});

	test('asks to overwrite, and a yes is true', async () => {
		const spy = new SpyConfirm(true);
		assert.strictEqual(await new ModalConflictPrompt(spy).askOverwrite('a.md'), true);
		assert.deepStrictEqual(spy.asked, [{ message: 'Overwrite "a.md"?', action: 'Overwrite' }]);
	});

	test('an empty name has its own texts', async () => {
		const spy = new SpyConfirm(false);
		const prompt = new ModalConflictPrompt(spy);
		await prompt.askReload('');
		await prompt.askOverwrite('');
		assert.deepStrictEqual(spy.asked.map(q => q.message), ['The file changed on disk since it was opened.', 'Overwrite the existing file?']);
	});

	test('hostile: a file name gives one short line in both questions', async () => {
		const spy = new SpyConfirm(false);
		const prompt = new ModalConflictPrompt(spy);
		await prompt.askReload(HOSTILE_NAME);
		await prompt.askOverwrite(HOSTILE_NAME);
		assert.strictEqual(spy.asked.length, 2);
		for (const { message } of spy.asked) {
			assert.ok(message.includes('a\uFFFDb\uFFFDx'), message);
			assert.ok(!/[\n\u202E]/u.test(message));
			assert.ok(message.length < 400, String(message.length));
		}
	});
});

suite('VsConfirmPrompt', () => {
	test('asks a modal warning with the detail; only the label is a yes', async () => {
		const calls: unknown[][] = [];
		const answers = ['Delete', undefined, 'Cancel'];
		await withWindow({ showWarningMessage: async (...args: unknown[]) => { calls.push(args); return answers.shift(); } }, async () => {
			const prompt = new VsConfirmPrompt();
			const question = { message: 'Delete a.md?', action: 'Delete', detail: 'For good.' };
			assert.strictEqual(await prompt.ask(question), true);
			assert.strictEqual(await prompt.ask(question), false);
			assert.strictEqual(await prompt.ask({ message: 'Delete a.md?', action: 'Delete' }), false);
		});
		assert.deepStrictEqual(calls[0], ['Delete a.md?', { modal: true, detail: 'For good.' }, 'Delete']);
		assert.deepStrictEqual(calls[2], ['Delete a.md?', { modal: true }, 'Delete']);
	});
});

suite('VsNotifier', () => {
	for (const [level, name] of LEVELS) {
		test(`${level}: calls ${name}, passes the actions, returns the pick`, async () => {
			const calls: unknown[][] = [];
			await withWindow({ [name]: async (...args: unknown[]) => { calls.push(args); return 'Two'; } }, async () => {
				assert.strictEqual(await new VsNotifier()[level]('It failed.', 'One', 'Two'), 'Two');
			});
			assert.deepStrictEqual(calls, [['It failed.', 'One', 'Two']]);
		});

		test(`hostile: ${level} shows no link`, async () => {
			const shown: string[] = [];
			await withWindow({ [name]: async (message: string) => { shown.push(message); return undefined; } }, async () => {
				await new VsNotifier()[level]('[x](command:workbench.action.quit) [y](command:z)');
			});
			assert.deepStrictEqual(shown, ['[x] (command:workbench.action.quit) [y] (command:z)']);
		});
	}
});

suite('OutputChannelLog', () => {
	const made: { name: string; channel: FakeChannel }[] = [];
	/**
	 * Makes a fake channel and records it.
	 *
	 * @param name - The name asked for.
	 * @returns The fake.
	 * @example
	 * createOutputChannel('a');
	 */
	const createOutputChannel = (name: string): FakeChannel => {
		const channel = new FakeChannel();
		made.push({ name, channel });
		return channel;
	};
	setup(() => { made.length = 0; });

	test('opens one channel with the first line, keeps the order, and dispose closes it', async () => {
		await withWindow({ createOutputChannel }, () => {
			const log = new OutputChannelLog('Test log');
			assert.strictEqual(made.length, 0);
			log.write('one');
			log.write('two');
			assert.deepStrictEqual(made.map(m => [m.name, m.channel.lines]), [['Test log', ['one', 'two']]]);
			log.dispose();
			assert.strictEqual(made[0]?.channel.closed, true);
		});
	});

	test('a line after dispose opens no channel and throws nothing', async () => {
		await withWindow({ createOutputChannel }, () => {
			const used = new OutputChannelLog('used');
			used.write('one');
			used.dispose();
			used.write('late');
			const unused = new OutputChannelLog('unused');
			unused.dispose();
			unused.write('late');
			assert.deepStrictEqual(made.map(m => [m.name, m.channel.lines]), [['used', ['one']]]);
		});
	});

	test('swallows what a channel closed by the host throws', async () => {
		await withWindow({ createOutputChannel }, () => {
			const log = new OutputChannelLog('closed');
			log.write('one');
			made[0]?.channel.dispose();
			assert.doesNotThrow(() => log.write('engine exited'));
			assert.deepStrictEqual(made.map(m => m.channel.lines), [['one']]);
		});
	});
});
