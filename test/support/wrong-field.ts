/**
 * Spoils one field of a good reply, to prove that a guard looks at it.
 *
 * Pattern: Prototype
 *
 * @example
 * WrongField.in({ files: [{ path: 'a' }] }, 'files.0.path'); // { files: [{ path: 5 }] }
 */
export class WrongField {
	/**
	 * Copies the reply with one other value.
	 *
	 * @param reply - A good reply; it stays as it is.
	 * @param at - The field, as keys joined by dots.
	 * @param value - What it gets; a number, which no text, flag, list or record is, by default.
	 * @returns The copy.
	 * @example
	 * WrongField.in(reply, 'subsets.0.index', 'x');
	 */
	static in(reply: unknown, at: string, value: unknown = 5): unknown {
		const copy = structuredClone(reply) as Record<string, unknown>;
		const keys = at.split('.');
		const last = keys.pop() ?? '';
		const parent = keys.reduce((node, key) => node[key] as Record<string, unknown>, copy);
		parent[last] = value;
		return copy;
	}
}
