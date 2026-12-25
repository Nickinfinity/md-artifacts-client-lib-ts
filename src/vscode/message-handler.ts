/**
 * One message between an extension and its page. The name says what it is; every other field is
 * unknown until someone checks it.
 *
 * Pattern: DTO
 *
 * @example
 * interface SaveMessage extends WebviewMessage { readonly title: string }
 */
export interface WebviewMessage {
	readonly command: string;
	readonly [field: string]: unknown;
}

/**
 * Handles one kind of message from a page.
 *
 * Pattern: Command
 *
 * @example
 * const save: MessageHandler<SaveMessage> = {
 * 	command: 'save',
 * 	accepts: (message): message is SaveMessage => typeof message['title'] === 'string',
 * 	handle: ({ title }) => store.save(title),
 * };
 */
export interface MessageHandler<M extends WebviewMessage = WebviewMessage> {
	/** The `command` of the messages it takes; no two handlers of one router share it. */
	readonly command: string;

	/**
	 * Says whether a message has the shape that `handle` reads. Changes and repairs nothing.
	 *
	 * @param message - A message with this command; its other fields are untrusted.
	 * @returns `false` to have it dropped.
	 * @example
	 * handler.accepts({ command: 'save' }); // false, the title is missing
	 */
	accepts(message: WebviewMessage): message is M;

	/**
	 * Does the work.
	 *
	 * @param message - A message that `accepts` took. Its shape is checked, its values are not: a path
	 * or an id still goes through its own guard.
	 * @returns Nothing, or a promise of the end.
	 * @throws An `EngineRequestError` reaches the user as a message; anything else goes to VS Code.
	 * @example
	 * await handler.handle(message);
	 */
	handle(message: M): void | Promise<void>;
}
