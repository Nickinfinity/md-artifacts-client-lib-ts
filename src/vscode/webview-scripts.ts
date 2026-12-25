/**
 * Pieces of client script that several webviews share. A client script cannot import, so each page
 * holds the text, once, inside its own outer function.
 *
 * Pattern: Flyweight
 *
 * @example
 * const script = `(() => {${new WebviewScripts().esc}})();`;
 */
export class WebviewScripts {
	/** Defines `esc(s)`, which does in the page what `Html.escape` does here. */
	readonly esc = `
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
`;
}
