import * as assert from 'node:assert';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import { ErrorPresenter } from '../../src/vscode/error-presenter.js';
import { MessageCatalog } from '../../src/vscode/message-catalog.js';
import { CLIENT_MESSAGES } from '../../src/vscode/messages/client.js';
import type { Notifier } from '../../src/vscode/ports.js';

/**
 * Keeps what it was asked to show and answers as the test says.
 *
 * Pattern: Adapter (test double)
 *
 * @example
 * const notifier = new RecordingNotifier(() => Promise.resolve(undefined));
 */
class RecordingNotifier implements Notifier {
	readonly shown: { readonly level: string; readonly message: string; readonly actions: readonly string[] }[] = [];

	/**
	 * Takes the answer.
	 *
	 * @param answer - What every toast does.
	 * @example
	 * new RecordingNotifier(actions => Promise.resolve(actions[0]));
	 */
	constructor(private readonly answer: (actions: readonly string[]) => Promise<string | undefined> = () => Promise.resolve(undefined)) {}

	/** @inheritdoc */
	error(message: string, ...actions: readonly string[]): Promise<string | undefined> { return this.show('error', message, actions); }

	/** @inheritdoc */
	warning(message: string, ...actions: readonly string[]): Promise<string | undefined> { return this.show('warning', message, actions); }

	/** @inheritdoc */
	info(message: string, ...actions: readonly string[]): Promise<string | undefined> { return this.show('info', message, actions); }

	/**
	 * Records one toast.
	 *
	 * @param level - The method called.
	 * @param message - Its text.
	 * @param actions - Its buttons.
	 * @returns The answer of the test.
	 * @example
	 * this.show('error', 'x', []);
	 */
	private show(level: string, message: string, actions: readonly string[]): Promise<string | undefined> {
		this.shown.push({ level, message, actions });
		return this.answer(actions);
	}
}

const catalog = new MessageCatalog([CLIENT_MESSAGES]);
/**
 * Waits for the toasts and their follow-up to finish.
 *
 * @returns Resolves after a short wait.
 * @example
 * await settle();
 */
const settle = () => new Promise(resolve => setTimeout(resolve, 20));
const codes = ['client.not_found', 'client.invalid_path', 'client.incompatible', 'client.unavailable', 'client.exited', 'client.timeout', 'client.protocol', 'client.closed', 'file.conflict', 'x.y'];

/**
 * Reports one code to a new presenter.
 *
 * @param code - The code.
 * @returns What was shown.
 * @example
 * shownFor('client.timeout');
 */
const shownFor = (code: string) => {
	const notifier = new RecordingNotifier();
	new ErrorPresenter(notifier, catalog, 'cargo install mda', () => undefined).report(new EngineRequestError({ code, params: {} }));
	return notifier.shown;
};

suite('ErrorPresenter', () => {
	test('shows the text of the code as an error', () => {
		assert.deepStrictEqual(shownFor('client.timeout'), [{ level: 'error', message: 'The engine did not answer in time.', actions: [] }]);
	});

	test('the install hint shows on a missing engine only', () => {
		const hinted = codes.filter(code => shownFor(code)[0].message.includes('cargo install mda'));
		assert.deepStrictEqual(hinted, ['client.not_found', 'client.invalid_path']);
		assert.strictEqual(shownFor('client.not_found')[0].message, 'Engine executable not found. Install: cargo install mda');
	});

	test('Restart is offered on the four codes that need it', () => {
		const offered = codes.filter(code => shownFor(code)[0].actions.length > 0);
		assert.deepStrictEqual(offered, ['client.not_found', 'client.invalid_path', 'client.incompatible', 'client.unavailable']);
		assert.deepStrictEqual(shownFor('client.unavailable')[0].actions, ['Restart engine']);
	});

	test('restart runs once when picked, and not otherwise', async () => {
		let runs = 0;
		const error = EngineRequestError.client('client.unavailable');
		new ErrorPresenter(new RecordingNotifier(), catalog, 'i', () => { runs++; }).report(error);
		await settle();
		assert.strictEqual(runs, 0);
		new ErrorPresenter(new RecordingNotifier(actions => Promise.resolve(actions[0])), catalog, 'i', () => { runs++; }).report(error);
		await settle();
		assert.strictEqual(runs, 1);
	});

	test('a toast that stays open never delays report', () => {
		const notifier = new RecordingNotifier(() => new Promise<never>(() => undefined));
		const result: void = new ErrorPresenter(notifier, catalog, 'i', () => undefined).report(EngineRequestError.client('client.closed'));
		assert.strictEqual(result, undefined);
		assert.strictEqual(notifier.shown.length, 1);
	});

	test('a notifier or a restart that fails never reaches the caller', async () => {
		const unhandled: unknown[] = [];
		const listen = (reason: unknown) => { unhandled.push(reason); };
		process.on('unhandledRejection', listen);
		try {
			const throwing = new RecordingNotifier(() => { throw new Error('sync'); });
			const rejecting = new RecordingNotifier(() => Promise.reject(new Error('async')));
			const picking = new RecordingNotifier(actions => Promise.resolve(actions[0]));
			const error = EngineRequestError.client('client.unavailable');
			for (const notifier of [throwing, rejecting, picking]) {
				assert.doesNotThrow(() => new ErrorPresenter(notifier, catalog, 'i', () => { throw new Error('restart'); }).report(error));
				assert.strictEqual(notifier.shown.length, 1);
			}
			await settle();
			assert.deepStrictEqual(unhandled, []);
		} finally {
			process.off('unhandledRejection', listen);
		}
	});
});
