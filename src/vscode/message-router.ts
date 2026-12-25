import type { LogSink } from '../core/contracts/log-sink.js';
import { EngineRequestError } from '../core/contracts/request-error.js';
import { ShapeGuard } from '../core/shape/shape-guard.js';
import type { ErrorReporter } from '../core/write/error-reporter.js';
import type { MessageHandler, WebviewMessage } from './message-handler.js';

/**
 * Takes what a page sends, which is untrusted, and runs the one handler that accepts it.
 *
 * Pattern: Command (invoker)
 *
 * @example
 * const router = new MessageRouter([new SaveHandler(store)], errors, log);
 */
export class MessageRouter {
	private readonly handlers: ReadonlyMap<string, MessageHandler>;

	/**
	 * Takes the handlers.
	 *
	 * @param handlers - One for each command.
	 * @param errors - Shows the engine errors.
	 * @param log - Gets one line for each message that is dropped, without any text of the message.
	 * @throws {Error} When two handlers have the same command.
	 * @example
	 * new MessageRouter([save, cancel], errors, log);
	 */
	constructor(handlers: readonly MessageHandler[], private readonly errors: ErrorReporter, private readonly log: LogSink) {
		this.handlers = new Map(handlers.map(handler => [handler.command, handler]));
		if (this.handlers.size !== handlers.length) { throw new Error('Two message handlers have the same command.'); }
	}

	/**
	 * Runs the handler of a message, or drops the message. It is never repaired.
	 *
	 * @param raw - What the page sent.
	 * @returns Resolves when the handler is done, or at once for a dropped message.
	 * @throws What a handler throws, but for an engine error, which goes to the user.
	 * @example
	 * webview.onDidReceiveMessage(raw => void router.route(raw));
	 */
	async route(raw: unknown): Promise<void> {
		if (!this.isMessage(raw)) { return this.log.write('webview message dropped: it has no command'); }
		const handler = this.handlers.get(raw.command);
		if (handler === undefined) { return this.log.write('webview message dropped: unknown command'); }
		if (!handler.accepts(raw)) { return this.log.write(`webview message dropped: wrong shape for ${handler.command}`); }
		try {
			await handler.handle(raw);
		} catch (error) {
			if (!(error instanceof EngineRequestError)) { throw error; }
			this.errors.report(error);
		}
	}

	/**
	 * Says whether a value is a message at all.
	 *
	 * @param raw - Anything.
	 * @returns `true` for an object whose `command` is a string.
	 * @example
	 * this.isMessage([]); // false
	 */
	private isMessage(raw: unknown): raw is WebviewMessage {
		return ShapeGuard.isRecord(raw) && ShapeGuard.isText(raw['command']);
	}
}
