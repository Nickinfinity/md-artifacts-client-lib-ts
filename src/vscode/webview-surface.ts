import * as vscode from 'vscode';
import type { Html } from './html.js';
import type { HtmlView } from './html-view.js';
import type { MessageRouter } from './message-router.js';
import type { WebviewChannel, WebviewContainer } from './webview-channel.js';

/** What a page may do. Both are asked for: VS Code would open the whole workspace to a page without roots. */
export type SurfaceOptions = Required<Pick<vscode.WebviewOptions, 'enableScripts' | 'localResourceRoots'>>;

/**
 * One screen of an extension, in a panel or in a view. It is the only writer of the page, and puts a
 * policy in front of it: a script runs by the nonce of its render and by nothing else.
 *
 * - `show` sets what the screen shows; `attach` gives it a place. They may come in any order.
 * - A view that VS Code closes leaves the screen alive, with its model and its waiting messages, for
 *   the next view. A panel that is closed ends it.
 * - After `dispose` every method does nothing, so a handler that is still running may finish.
 *
 * Pattern: Template Method, Bridge (abstraction)
 *
 * @example
 * const info = new InfoSurface(new WebviewChannel(new Set()), new InfoView(html), router, html);
 * info.show(model);
 * info.attach(vscode.window.createWebviewPanel('my.info', title, vscode.ViewColumn.Beside));
 */
export abstract class WebviewSurface<M> implements vscode.Disposable {
	private readonly ended = new vscode.EventEmitter<void>();
	/** Fires once, when the screen ended: by `dispose`, or because its panel was closed. */
	readonly onDidDispose: vscode.Event<void> = this.ended.event;
	private container: WebviewContainer | undefined;
	private subscriptions: vscode.Disposable[] = [];
	/** Boxed, so that `undefined` can be a model. */
	private shown: { readonly model: M } | undefined;
	private disposed = false;

	/** What the page may do. Read at each `attach`. */
	protected abstract readonly options: SurfaceOptions;

	/**
	 * Takes the parts.
	 *
	 * @param channel - Sends to the page; the handlers of the router post through the same one. The
	 * screen ends it.
	 * @param view - Writes the page.
	 * @param router - Gets every message of the page.
	 * @param html - Makes the nonce and the style links.
	 * @example
	 * super(channel, view, router, html);
	 */
	constructor(
		private readonly channel: WebviewChannel,
		private readonly view: HtmlView<M>,
		private readonly router: Pick<MessageRouter, 'route'>,
		private readonly html: Pick<Html, 'nonce' | 'styleLinks'>,
	) {}

	/**
	 * Names the style sheets of the page, in order.
	 *
	 * @param model - What is about to be shown.
	 * @returns Files under one of the resource roots.
	 * @example
	 * protected styles(): readonly vscode.Uri[] { return [vscode.Uri.joinPath(this.root, 'base.css')]; }
	 */
	protected abstract styles(model: M): readonly vscode.Uri[];

	/**
	 * Puts the screen into a panel or a view, in place of the last one. Call it as soon as VS Code
	 * hands the container over. The last container stays open; closing it is up to the caller. Listen to
	 * `onDidDispose` of the screen, not of the panel: a listener set on the panel before `attach` runs
	 * while the screen still holds the closed panel.
	 *
	 * @param container - New, or at least not disposed.
	 * @throws As `show`. The screen is then in the new place without a page; a later `show` fills it.
	 * @example
	 * resolveWebviewView(view: vscode.WebviewView): void { this.attach(view); }
	 */
	attach(container: WebviewContainer): void {
		if (this.disposed) { return; }
		this.detach();
		this.container = container;
		container.webview.options = this.options;
		this.subscriptions = [
			container.webview.onDidReceiveMessage((raw: unknown) => void this.router.route(raw)),
			container.onDidDispose(() => 'reveal' in container ? this.dispose() : this.detach()),
		];
		// After the page: what waited is for this one, and a new page drops what the old one got. Also
		// after a page that failed: the next `show` finds the screen and its channel in the same place.
		try { this.render(this.shown); } finally { this.channel.attach(container); }
	}

	/**
	 * Shows something else: a new page with a new nonce. Messages that still wait were for the page
	 * before, so they are dropped; post after `show`, not before. Messages already sent are not sent
	 * again to the next view: keep the model up to date.
	 *
	 * @param model - What to show. Kept, and shown again in the next view.
	 * @throws What the view or `styles` throws. The screen then stays as it was: page, model and
	 * waiting messages.
	 * @example
	 * surface.show({ title: 'a' });
	 */
	show(model: M): void {
		if (this.disposed) { return; }
		this.render({ model });
		this.shown = { model };
		this.channel.clear();
	}

	/**
	 * Ends the screen: closes its panel, takes no more messages and sends none. A view stays, since
	 * only VS Code can close it. A second call does nothing.
	 *
	 * @example
	 * surface.dispose();
	 */
	dispose(): void {
		if (this.disposed) { return; }
		this.disposed = true;
		const container = this.container;
		this.detach();
		this.channel.dispose();
		if (container && 'reveal' in container) { container.dispose(); }
		this.ended.fire();
		this.ended.dispose();
	}

	/**
	 * Writes the page when there is a place for it and something to show.
	 *
	 * @param shown - The model, boxed.
	 * @throws As `show`.
	 * @example
	 * this.render(this.shown);
	 */
	private render(shown: { readonly model: M } | undefined): void {
		if (!this.container || !shown) { return; }
		const { webview } = this.container;
		const { model } = shown;
		const nonce = this.html.nonce();
		const styles = this.html.styleLinks(this.styles(model).map(file => webview.asWebviewUri(file).toString()));
		const page = this.view.render(model, { nonce, cspSource: webview.cspSource, styles });
		// A browser enforces every policy of a page, so nothing the view writes after this one can loosen it.
		// The document type of the view is then a second one, which a browser skips.
		webview.html = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${nonce}'; frame-src 'none'; object-src 'none'; base-uri 'none'">\n${page}`;
	}

	/**
	 * Lets go of the container without closing it.
	 *
	 * @example
	 * this.detach();
	 */
	private detach(): void {
		for (const subscription of this.subscriptions.splice(0)) { subscription.dispose(); }
		this.container = undefined;
	}
}
