const MAX_LENGTH = 300;
/** Control characters, halves of a cut character, line separators, and all twelve that change the direction of a text. */
const UNSEEN = /[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/gu;

/**
 * Untrusted text made fit to stand inside one line of a message. Not an escape: a text that goes into
 * HTML still needs `Html.escape`.
 *
 * Pattern: Value Object
 *
 * @example
 * new DisplayText('a\nb').shown; // 'a\uFFFDb'
 */
export class DisplayText {
	/** The text with U+FFFD for each unseen character, cut at 300 characters. */
	readonly shown: string;

	/**
	 * Cleans the text.
	 *
	 * @param text - The name of a file, an error code or a param.
	 * @example
	 * new DisplayText(params['path'] ?? '');
	 */
	constructor(text: string) {
		const start = text.slice(0, MAX_LENGTH).replaceAll(UNSEEN, '\uFFFD');
		this.shown = text.length > MAX_LENGTH ? `${start}…` : start;
	}
}
