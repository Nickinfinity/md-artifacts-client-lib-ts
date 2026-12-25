import * as assert from 'node:assert';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import type { MessageHandler, WebviewMessage } from '../../src/vscode/message-handler.js';
import { MessageRouter } from '../../src/vscode/message-router.js';
import { MemoryLog } from '../support/memory-log.js';

const NO_COMMAND = 'webview message dropped: it has no command';
const UNKNOWN = 'webview message dropped: unknown command';
const WRONG_SHAPE = 'webview message dropped: wrong shape for save';

/**
 * Records what reaches a router's handler, reporter and log.
 *
 * Pattern: Command (test double)
 *
 * @example
 * const fixture = new Fixture();
 */
class Fixture implements MessageHandler {
	readonly command = 'save';
	readonly handled: WebviewMessage[] = [];
	readonly reported: EngineRequestError[] = [];
	readonly log = new MemoryLog();
	readonly router: MessageRouter;

	/**
	 * Builds a router over this one handler.
	 *
	 * @param work - What `handle` does after recording.
	 * @param shape - What `accepts` answers.
	 * @example
	 * new Fixture(() => Promise.reject(new Error('x')));
	 */
	constructor(
		private readonly work: () => void | Promise<void> = () => undefined,
		private readonly shape: (message: WebviewMessage) => boolean = message => typeof message['title'] === 'string',
	) {
		this.router = new MessageRouter([this], { report: error => { this.reported.push(error); } }, this.log);
	}

	/** @inheritdoc */
	accepts(message: WebviewMessage): message is WebviewMessage {
		return this.shape(message);
	}

	/** @inheritdoc */
	handle(message: WebviewMessage): void | Promise<void> {
		this.handled.push(message);
		return this.work();
	}
}

suite('MessageRouter', () => {
	const hostile: readonly (readonly [string, unknown, string])[] = [
		['undefined', undefined, NO_COMMAND],
		['null', null, NO_COMMAND],
		['a text', 'save', NO_COMMAND],
		['an empty list', [], NO_COMMAND],
		['a list with a command', Object.assign([], { command: 'save', title: 't' }), NO_COMMAND],
		['an empty object', {}, NO_COMMAND],
		['a list as command', { command: ['cancel'] }, NO_COMMAND],
		['__proto__', { command: '__proto__' }, UNKNOWN],
		['constructor', { command: 'constructor' }, UNKNOWN],
		['a line break', { command: 'x\nengine started' }, UNKNOWN],
		['a leading space', { command: ' save', title: 't' }, UNKNOWN],
		['a trailing line break', { command: 'save\n', title: 't' }, UNKNOWN],
		['other case', { command: 'SAVE', title: 't' }, UNKNOWN],
		['a wrong shape with a secret', { command: 'save', password: 's3cret' }, WRONG_SHAPE],
	];
	for (const [name, raw, line] of hostile) {
		test(`drops ${name}`, async () => {
			const fixture = new Fixture();
			await fixture.router.route(raw);
			assert.deepStrictEqual(fixture.handled, []);
			assert.deepStrictEqual(fixture.log.lines, [line]);
			assert.deepStrictEqual(fixture.reported, []);
		});
	}

	test('hands a good message to its handler once, as the same object', async () => {
		const fixture = new Fixture();
		const message = { command: 'save', title: 't' };
		await fixture.router.route(message);
		assert.strictEqual(fixture.handled.length, 1);
		assert.strictEqual(fixture.handled[0], message);
		assert.deepStrictEqual(fixture.log.lines, []);
	});

	test('rejects with what accepts throws', async () => {
		const failure = new EngineRequestError({ code: 'file.not_found', params: {} });
		const fixture = new Fixture(undefined, () => { throw failure; });
		await assert.rejects(fixture.router.route({ command: 'save' }), error => error === failure);
		assert.deepStrictEqual(fixture.handled, []);
		assert.deepStrictEqual(fixture.reported, []);
	});

	const engine = new EngineRequestError({ code: 'file.not_found', params: {} });
	const other = new Error('bug');
	const ways: readonly (readonly [string, (error: Error) => void | Promise<void>])[] = [
		['thrown', error => { throw error; }],
		['rejected', error => Promise.reject(error)],
	];
	for (const [way, fail] of ways) {
		test(`reports a ${way} engine error once`, async () => {
			const fixture = new Fixture(() => fail(engine));
			await fixture.router.route({ command: 'save', title: 't' });
			assert.deepStrictEqual(fixture.reported, [engine]);
		});

		test(`lets another ${way} error out, unreported`, async () => {
			const fixture = new Fixture(() => fail(other));
			await assert.rejects(fixture.router.route({ command: 'save', title: 't' }), error => error === other);
			assert.deepStrictEqual(fixture.reported, []);
		});
	}

	test('refuses two handlers of one command', () => {
		const { log } = new Fixture();
		assert.throws(() => new MessageRouter([new Fixture(), new Fixture()], { report: assert.fail }, log), Error);
	});
});
