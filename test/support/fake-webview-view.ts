import * as vscode from 'vscode';

/**
 * A webview view that a test shows, hides and closes. As in VS Code, a closed one still says that it is
 * on screen, and loses what is posted to it. (A closed panel throws; a test uses a real one.)
 *
 * Pattern: Adapter (test double)
 *
 * @example
 * const view = new FakeWebviewView(true);
 */
export class FakeWebviewView implements vscode.WebviewView {
	readonly viewType = 'mda-test.view';
	/** What the page got. */
	readonly posted: unknown[] = [];
	/** Every page that was set, in order. */
	readonly pages: string[] = [];
	options: vscode.WebviewOptions = {};
	private closed = false;
	private readonly messages = new vscode.EventEmitter<unknown>();
	private readonly visibility = new vscode.EventEmitter<void>();
	private readonly end = new vscode.EventEmitter<void>();
	readonly onDidChangeVisibility = this.visibility.event;
	readonly onDidDispose = this.end.event;
	readonly webview: vscode.Webview;

	/**
	 * Opens the view.
	 *
	 * @param onScreen - Whether it starts on screen.
	 * @example
	 * new FakeWebviewView(false);
	 */
	constructor(private onScreen: boolean) {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		const view = this;
		this.webview = {
			onDidReceiveMessage: this.messages.event,
			cspSource: 'fake-source',
			asWebviewUri: uri => uri.with({ scheme: 'webview' }),
			postMessage: message => {
				if (!view.closed) { view.posted.push(message); }
				return Promise.resolve(!view.closed);
			},
			get options() { return view.options; },
			set options(value) { view.options = value; },
			get html() { return view.pages.at(-1) ?? ''; },
			set html(value) { view.pages.push(value); },
		};
	}

	/** Whether the view is on screen. */
	get visible(): boolean { return this.onScreen; }

	/** @inheritdoc */
	show(): void { this.turn(true); }

	/**
	 * Shows or hides the view, and tells the listeners.
	 *
	 * @param onScreen - The new state.
	 * @example
	 * view.turn(true);
	 */
	turn(onScreen: boolean): void { this.onScreen = onScreen; this.visibility.fire(); }

	/**
	 * Sends a message as the page would.
	 *
	 * @param message - Anything.
	 * @example
	 * view.send({ command: 'save' });
	 */
	send(message: unknown): void { this.messages.fire(message); }

	/**
	 * Closes the view, as the user does with its context menu.
	 *
	 * @example
	 * view.close();
	 */
	close(): void { this.closed = true; this.end.fire(); }
}
