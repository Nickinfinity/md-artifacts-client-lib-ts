/**
 * Shows a toast with actions. Never waits for the user unless the caller awaits the answer.
 *
 * Pattern: Adapter (port)
 *
 * @example
 * const picked = await notifier.error('It failed.', 'Retry');
 */
export interface Notifier {
	/**
	 * Tells about a failure.
	 *
	 * @param message - Plain text; it may hold untrusted names.
	 * @param actions - Labels of the buttons.
	 * @returns The label the user picked, or `undefined` when the toast went away.
	 * @example
	 * void notifier.error('It failed.');
	 */
	error(message: string, ...actions: readonly string[]): Promise<string | undefined>;

	/**
	 * Tells about something the user should look at.
	 *
	 * @param message - As in `error`.
	 * @param actions - As in `error`.
	 * @returns As `error`.
	 * @example
	 * void notifier.warning('Two variables have no value.');
	 */
	warning(message: string, ...actions: readonly string[]): Promise<string | undefined>;

	/**
	 * Tells about something that went well.
	 *
	 * @param message - As in `error`.
	 * @param actions - As in `error`.
	 * @returns As `error`.
	 * @example
	 * void notifier.info('Saved.');
	 */
	info(message: string, ...actions: readonly string[]): Promise<string | undefined>;
}

/**
 * A question with one way to say yes.
 *
 * Pattern: DTO
 *
 * @example
 * const question: ConfirmQuestion = { message: 'Delete a.md?', action: 'Delete' };
 */
export interface ConfirmQuestion {
	readonly message: string;
	/** Label of the button that means yes. */
	readonly action: string;
	/** What follows from a yes. */
	readonly detail?: string;
}

/**
 * Asks a modal question.
 *
 * Pattern: Adapter (port)
 *
 * @example
 * if (await confirm.ask({ message: 'Delete a.md?', action: 'Delete' })) { remove(); }
 */
export interface ConfirmPrompt {
	/**
	 * Asks, and waits for the answer.
	 *
	 * @param question - The question.
	 * @returns `true` only when the user pressed the button; Cancel and Escape both mean no.
	 * @example
	 * await confirm.ask({ message: 'Overwrite a.md?', action: 'Overwrite' });
	 */
	ask(question: ConfirmQuestion): Promise<boolean>;
}

/**
 * One command of an extension.
 *
 * Pattern: Command
 *
 * @example
 * const refresh: UserCommand = { id: 'my-extension.refresh', run: () => view.refresh() };
 */
export interface UserCommand {
	/** The id under `contributes.commands`. */
	readonly id: string;

	/**
	 * Does the work.
	 *
	 * @param args - What the caller passed: any extension may, so they are untrusted.
	 * @returns The answer for the caller, awaited.
	 * @throws An `EngineRequestError` reaches the user as a message; anything else goes to VS Code.
	 * @example
	 * await command.run(node);
	 */
	run(...args: readonly unknown[]): unknown;
}
