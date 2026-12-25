/**
 * The vault this window works on, and who wants to know when it changes. It reads and checks nothing.
 *
 * Pattern: Observer (subject)
 *
 * @example
 * const session = new SessionVault();
 */
export class SessionVault {
	private current: string | undefined;
	private readonly listeners = new Set<() => void>();

	/**
	 * The vault in use.
	 *
	 * @returns Its absolute path, or `undefined` when none is selected.
	 * @example
	 * session.path;
	 */
	get path(): string | undefined {
		return this.current;
	}

	/**
	 * Changes the vault and tells the listeners. The same path again tells nobody.
	 *
	 * @param path - Absolute path as the engine reports it, or `undefined` for none.
	 * @example
	 * session.select((await client.vault.current()).path);
	 */
	select(path: string | undefined): void {
		if (path === this.current) { return; }
		this.current = path;
		// A copy, so one added now waits for the next change; the check skips one that another just stopped.
		for (const listener of [...this.listeners]) {
			if (this.listeners.has(listener)) { listener(); }
		}
	}

	/**
	 * Calls a function after every change.
	 *
	 * @param listener - Called without a payload: it reads `path`. The same function twice is one listener.
	 * @returns Ends the subscription; a second call does nothing.
	 * @example
	 * const stop = session.onChange(() => refresh(session.path));
	 */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => { this.listeners.delete(listener); };
	}
}
