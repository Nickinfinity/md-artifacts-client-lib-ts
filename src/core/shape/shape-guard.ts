/**
 * Says whether an untrusted value has a shape. It narrows or refuses, and never repairs.
 * No method throws.
 *
 * Pattern: Specification
 *
 * @example
 * ShapeGuard.isRecord(JSON.parse(line));
 */
export class ShapeGuard {
	/**
	 * Says whether a value is a plain keyed object, not `null` and not an array.
	 *
	 * @param value - Anything.
	 * @returns `true` when its fields may be read; each field is still unknown.
	 * @example
	 * ShapeGuard.isRecord([]); // false
	 */
	static isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
		return typeof value === 'object' && value !== null && !Array.isArray(value);
	}

	/**
	 * Says whether a value is an array whose every entry passes.
	 *
	 * @param value - Anything.
	 * @param accepts - The guard of one entry.
	 * @returns `true` for an empty array too.
	 * @example
	 * ShapeGuard.isListOf(['a'], ShapeGuard.isText); // true
	 */
	static isListOf<T>(value: unknown, accepts: (entry: unknown) => entry is T): value is readonly T[] {
		return Array.isArray(value) && value.every(entry => accepts(entry));
	}

	/**
	 * Says whether a value is a string; the entry guard of `isListOf`.
	 *
	 * @param value - Anything.
	 * @returns `true` for a string, the empty one included.
	 * @example
	 * ShapeGuard.isText(5); // false
	 */
	static isText(value: unknown): value is string {
		return typeof value === 'string';
	}

	/**
	 * Says whether a value is `true` or `false`.
	 *
	 * @param value - Anything.
	 * @returns `false` for `0`, `''` and `undefined`.
	 * @example
	 * ShapeGuard.isFlag('true'); // false
	 */
	static isFlag(value: unknown): value is boolean {
		return typeof value === 'boolean';
	}

	/**
	 * Says whether a value is an object of strings, as the params of an engine error are.
	 *
	 * @param value - Anything.
	 * @returns `true` when every own value is a string.
	 * @example
	 * ShapeGuard.isTextRecord({ path: 'a.md' }); // true
	 */
	static isTextRecord(value: unknown): value is Readonly<Record<string, string>> {
		return ShapeGuard.isRecord(value) && Object.values(value).every(ShapeGuard.isText);
	}

	/**
	 * Says whether a value is the data of an engine error: a code with string params.
	 *
	 * @param value - Anything.
	 * @returns `true` when both fields have their type; the code itself may be unknown.
	 * @example
	 * ShapeGuard.isErrorData({ code: 'file.not_found', params: { path: 'a.md' } }); // true
	 */
	static isErrorData(value: unknown): value is { readonly code: string; readonly params: Readonly<Record<string, string>> } {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['code']) && ShapeGuard.isTextRecord(value['params']);
	}
}
