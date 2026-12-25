/**
 * Cuts a text stream into lines at `\n` only, so U+2028, U+2029 and `\r` stay inside their line. Empty
 * lines are left out. It sets no length limit: the caller reads `pending` and stops feeding it.
 *
 * Pattern: Iterator
 *
 * @example
 * new LineSplitter().push('a\nb'); // ['a']
 */
export class LineSplitter {
	/** The unfinished line, kept in pieces: joining them on every chunk is quadratic. */
	private pieces: string[] = [];
	private length = 0;

	/**
	 * Length of the unfinished last line, in characters.
	 *
	 * @returns `0` right after a `\n`.
	 * @example
	 * splitter.pending; // 1 after push('a\nb')
	 */
	get pending(): number {
		return this.length;
	}

	/**
	 * Takes the next chunk.
	 *
	 * @param chunk - Decoded text.
	 * @returns The lines this chunk finished, without their `\n`.
	 * @example
	 * splitter.push('c\n'); // ['bc'] after push('a\nb')
	 */
	push(chunk: string): readonly string[] {
		const lines = chunk.split('\n');
		const rest = lines.pop() ?? '';
		if (lines.length > 0) {
			this.pieces.push(lines[0]);
			lines[0] = this.pieces.join('');
			this.pieces = [];
			this.length = 0;
		}
		if (rest !== '') {
			this.pieces.push(rest);
			this.length += rest.length;
		}
		return lines.filter(line => line !== '');
	}
}
