import * as vscode from 'vscode';
import type { SessionVault } from '../core/vault/session-vault.js';

/**
 * Tells that notes of the session vault changed, or that another vault was selected.
 *
 * Pattern: Observer (subject)
 *
 * @example
 * const watcher = new VaultWatcher(session);
 */
export class VaultWatcher implements vscode.Disposable {
	private readonly quiet = new vscode.EventEmitter<void>();
	/** Fires 150 ms after the last event of a burst, without a payload. A listener that throws stops no other. */
	readonly onChange: vscode.Event<void> = this.quiet.event;
	private readonly stopFollowing: () => void;
	private files: vscode.FileSystemWatcher | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;

	/**
	 * Follows the vault, the one already selected too.
	 *
	 * @param vault - The vault of this window.
	 * @param watch - Opens the watcher of the files; a test passes its own.
	 * @example
	 * new VaultWatcher(session);
	 */
	constructor(
		private readonly vault: SessionVault,
		private readonly watch: (pattern: vscode.GlobPattern) => vscode.FileSystemWatcher =
			pattern => vscode.workspace.createFileSystemWatcher(pattern),
	) {
		this.stopFollowing = vault.onChange(() => this.follow());
		this.follow();
	}

	/**
	 * Ends the watching; a change that waits is not told any more.
	 *
	 * @example
	 * watcher.dispose();
	 */
	dispose(): void {
		this.stopFollowing();
		this.files?.dispose();
		clearTimeout(this.timer);
		this.quiet.dispose();
	}

	/**
	 * Watches the files of the current vault in place of those of the last one.
	 *
	 * @example
	 * this.follow();
	 */
	private follow(): void {
		this.files?.dispose();
		this.files = undefined;
		const root = this.vault.path;
		if (root === undefined) { return; }
		// ponytail: VS Code reports a renamed or deleted folder as an event of the folder, which `*.md`
		// does not match; `**` would also report every write in `.obsidian`.
		this.files = this.watch(new vscode.RelativePattern(vscode.Uri.file(root), '**/*.md'));
		this.files.onDidCreate(() => this.changed());
		this.files.onDidChange(() => this.changed());
		this.files.onDidDelete(() => this.changed());
		this.changed();
	}

	/**
	 * Notes one event and waits for the end of the burst.
	 *
	 * @example
	 * this.changed();
	 */
	private changed(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.quiet.fire(), 150);
	}
}
