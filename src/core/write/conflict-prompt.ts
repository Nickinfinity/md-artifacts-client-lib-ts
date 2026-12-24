/**
 * Asks the user about a file that is not the one a write expected. Closing the question means no.
 *
 * Pattern: Strategy (port)
 *
 * @example
 * const prompt: ConflictPrompt = new ModalConflictPrompt(confirm);
 */
export interface ConflictPrompt {
	/**
	 * Asks whether to load a file again that changed since it was read. The write is lost either way.
	 *
	 * @param file - Its name without folders, for display only: it can be any text, or `''`.
	 * @returns `true` only when the user said yes.
	 * @example
	 * if (await prompt.askReload('a.md')) { reopen(); }
	 */
	askReload(file: string): Promise<boolean>;

	/**
	 * Asks whether to replace a file whose content the user may never have seen.
	 *
	 * @param file - Its name without folders, for display only: it can be any text, or `''`.
	 * @returns `true` only when the user said yes.
	 * @example
	 * if (await prompt.askOverwrite('a.md')) { replace(); }
	 */
	askOverwrite(file: string): Promise<boolean>;
}
