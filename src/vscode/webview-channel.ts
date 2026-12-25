import type * as vscode from 'vscode';
import type { WebviewMessage } from './message-handler.js';

/** What can hold a page. Closing a panel ends it; VS Code may close a view and later open another in its place. */
export type WebviewContainer = vscode.WebviewPanel | vscode.WebviewView;

/**
 * Sends messages to a page and keeps them while there is none on screen: VS Code drops what is
 * posted to a hidden page. The queue outlives the container, so it reaches the next one.
 *
 * Pattern: Bridge (implementor)
 *
 * @example
 * const channel = new WebviewChannel(new Set(['blockUpdated']));
 */
export class WebviewChannel implements vscode.Disposable {
	private queue: WebviewMessage[] = [];
	private container: WebviewContainer | undefined;
	private subscriptions: vscode.Disposable[] = [];
	private disposed = false;

	/**
	 * Takes the exceptions of the queue.
	 *
	 * @param events - Commands that each tell a fact of their own, such as which block was saved: all
	 * of them wait, in order. Of every other command only the last message waits.
	 * @example
	 * new WebviewChannel(new Set());
	 */
	constructor(private readonly events: ReadonlySet<string>) {}

	/**
	 * Sends to this container from now on, first what waited. `WebviewSurface` calls it.
	 *
	 * @param container - A container that is not disposed, with its page set.
	 * @example
	 * channel.attach(panel);
	 */
	attach(container: WebviewContainer): void {
		if (this.disposed) { return; }
		this.detach();
		this.container = container;
		this.subscriptions = [
			'reveal' in container ? container.onDidChangeViewState(() => this.flush()) : container.onDidChangeVisibility(() => this.flush()),
			// Even reading `visible` throws on a disposed container.
			container.onDidDispose(() => this.detach()),
		];
		this.flush();
	}

	/**
	 * Sends a message, now or once a page is on screen. Dropped after `dispose`.
	 *
	 * @param message - The message; it must survive `JSON.stringify`: one that does not is an
	 * unhandled rejection.
	 * @example
	 * channel.post({ command: 'fileUpdated', title });
	 */
	post(message: WebviewMessage): void {
		if (this.disposed) { return; }
		const waiting = this.events.has(message.command) ? -1 : this.queue.findIndex(({ command }) => command === message.command);
		this.queue.splice(waiting === -1 ? this.queue.length : waiting, 1, message);
		this.flush();
	}

	/**
	 * Drops what waits: it was meant for a page that is gone.
	 *
	 * @example
	 * channel.clear();
	 */
	clear(): void {
		this.queue = [];
	}

	/**
	 * Ends the channel; a later `post` or `attach` does nothing. Does not close the container.
	 *
	 * @example
	 * channel.dispose();
	 */
	dispose(): void {
		this.disposed = true;
		this.detach();
		this.clear();
	}

	/**
	 * Sends what waits when the page is on screen.
	 *
	 * @example
	 * this.flush();
	 */
	private flush(): void {
		if (!this.container?.visible) { return; }
		for (const message of this.queue.splice(0)) { void this.container.webview.postMessage(message); }
	}

	/**
	 * Lets go of the container.
	 *
	 * @example
	 * this.detach();
	 */
	private detach(): void {
		for (const subscription of this.subscriptions.splice(0)) { subscription.dispose(); }
		this.container = undefined;
	}
}
