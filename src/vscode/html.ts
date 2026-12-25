import { randomInt } from 'node:crypto';

/** The five characters that can end a text or an attribute, and their entities. */
const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Letters and digits only: a nonce stands unquoted in a content security policy. */
const NONCE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const NONCE_LENGTH = 32;

/**
 * Escapes text for the place in a page where it goes, and builds the parts that every page needs.
 *
 * Pattern: Facade
 *
 * @example
 * const html = new Html();
 */
export class Html {
	/**
	 * Makes text safe between tags and inside a quoted attribute. Never inside a script: use
	 * `scriptString` there.
	 *
	 * @param text - Any text.
	 * @returns The text with `&`, `<`, `>`, `"` and `'` as entities.
	 * @example
	 * html.escape('<b>'); // '&lt;b&gt;'
	 */
	escape(text: string): string {
		return text.replaceAll(/[&<>"']/g, character => ENTITIES[character]!);
	}

	/**
	 * Makes text a string literal of a client script. A text that the script turns into HTML goes
	 * through `escape` first.
	 *
	 * @param text - Any text.
	 * @returns The literal with its own quotes. Neither `</` nor `<!--` is left in it.
	 * @example
	 * `const label = ${html.scriptString('Off')};`; // const label = "Off";
	 */
	scriptString(text: string): string {
		// `</` ends the script element whatever the JavaScript says; `<!--` changes how a later `</script>` is read.
		return JSON.stringify(text).replaceAll('</', String.raw`<\/`).replaceAll('<!--', String.raw`<\!--`);
	}

	/**
	 * Links the style sheets, in the order given.
	 *
	 * @param uris - Webview URIs; an empty one is left out.
	 * @returns One `<link>` tag per line.
	 * @example
	 * html.styleLinks(['/base.css', '/form.css']);
	 */
	styleLinks(uris: readonly string[]): string {
		return uris
			.filter(uri => uri !== '')
			.map(uri => `<link rel="stylesheet" href="${this.escape(uri)}">`)
			.join('\n');
	}

	/**
	 * Makes the secret that lets the scripts of one page run. Take a new one for every render.
	 *
	 * @returns 32 random letters and digits.
	 * @example
	 * const nonce = html.nonce();
	 */
	nonce(): string {
		return Array.from({ length: NONCE_LENGTH }, () => NONCE_ALPHABET.charAt(randomInt(NONCE_ALPHABET.length))).join('');
	}
}
