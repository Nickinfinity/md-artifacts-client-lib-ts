/**
 * What a page needs from the webview that shows it, new for every render.
 *
 * Pattern: DTO
 *
 * @example
 * const parts: PageParts = { nonce: html.nonce(), cspSource: webview.cspSource, styles: '' };
 */
export interface PageParts {
	/** The secret of this page: in its policy, and on each `<script>` and inline `<style>`. */
	readonly nonce: string;
	/** Where the files of the extension come from, for `style-src` and `font-src`. */
	readonly cspSource: string;
	/** The `<link>` tags of the style sheets, ready to stand in `<head>`. */
	readonly styles: string;
}

/**
 * Writes one page, or one part of a page. It holds no state and sends nothing.
 *
 * Pattern: Composite (component)
 *
 * @example
 * class InfoView implements HtmlView<Info> { render(info: Info, page: PageParts): string { … } }
 */
export interface HtmlView<M> {
	/**
	 * Writes the HTML. The view escapes every value of the model for the place where it goes.
	 *
	 * @param model - What to show; its texts are untrusted.
	 * @param page - The parts of this render.
	 * @returns For a whole page: a document with a policy of its own that starts with
	 * `default-src 'none'` and names its styles, fonts and images. Each `<script>` carries `page.nonce`:
	 * `WebviewSurface` lets no other run, whatever the policy of the view says. Nobody checks that
	 * policy: without it the page loads images, styles and fonts from anywhere, and VS Code does not
	 * warn, because it finds the policy of `WebviewSurface`.
	 * @example
	 * view.render(model, page);
	 */
	render(model: M, page: PageParts): string;
}
