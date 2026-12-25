import type * as vscode from 'vscode';

/**
 * The life of an extension: build, register, start, dispose. A subclass is its Composition Root.
 *
 * Pattern: Template Method, Composition Root (base)
 *
 * @example
 * const app = new MyApp(context);
 * context.subscriptions.push(app);
 * await app.activate();
 */
export abstract class ExtensionApp<Parts> implements vscode.Disposable {
	private readonly owned: vscode.Disposable[] = [];
	private disposed = false;

	/**
	 * Builds the objects. Passes each one that must be disposed to `own`, as soon as it exists.
	 *
	 * @returns What the other two steps need.
	 * @example
	 * protected build(): Parts { return { client: this.own(factory.create()) }; }
	 */
	protected abstract build(): Parts;

	/**
	 * Registers commands and views. They work from here on, before `start` has ended.
	 *
	 * @param parts - What `build` made.
	 * @example
	 * protected register({ commands }: Parts): void { commands.register(new RefreshCommand(view)); }
	 */
	protected abstract register(parts: Parts): void;

	/**
	 * Does the first work, such as asking for the vault. An error ends the extension, its commands
	 * included: catch here what the user can repair, such as an engine that is not installed.
	 *
	 * @param parts - What `build` made.
	 * @returns Nothing, or a promise of the end.
	 * @example
	 * protected async start({ client }: Parts): Promise<void> { await client.vault.current(); }
	 */
	protected abstract start(parts: Parts): void | Promise<void>;

	/**
	 * Runs the three steps. Call it once: a second call would build and register everything again.
	 *
	 * @returns Resolves when `start` has ended.
	 * @throws What a step threw, after everything built so far was disposed.
	 * @example
	 * await app.activate();
	 */
	async activate(): Promise<void> {
		try {
			const parts = this.build();
			this.register(parts);
			await this.start(parts);
		} catch (error) {
			// The first error is the one that explains.
			try { this.dispose(); } catch { /* a part that fails to close */ }
			throw error;
		}
	}

	/**
	 * Disposes every part, the last one first. A second call does nothing.
	 *
	 * @throws The last error of a part, after all of them were disposed.
	 * @example
	 * app.dispose();
	 */
	dispose(): void {
		if (this.disposed) { return; }
		this.disposed = true;
		this.release();
	}

	/**
	 * Disposes what is left. A part that throws stops no other.
	 *
	 * @throws As `dispose`.
	 * @example
	 * this.release();
	 */
	private release(): void {
		const part = this.owned.pop();
		if (part === undefined) { return; }
		try { part.dispose(); } finally { this.release(); }
	}

	/**
	 * Gives a part to the app, which disposes it at the end; at once when the end has already been.
	 *
	 * @param part - The part.
	 * @returns The same part.
	 * @example
	 * const log = this.own(new OutputChannelLog('My extension'));
	 */
	protected own<Part extends vscode.Disposable>(part: Part): Part {
		if (this.disposed) { part.dispose(); } else { this.owned.push(part); }
		return part;
	}
}
