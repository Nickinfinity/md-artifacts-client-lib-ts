import type { EngineErrorData } from '../contracts/request-error.js';
import type { EngineModel, EngineVar, Frontmatter, VksValue, WriteResult } from '../engine/ops.js';
import { ShapeGuard } from '../shape/shape-guard.js';

/**
 * The fields that only some types have, under the names of the wire. The one list: a new one is guarded
 * and translated by adding it here.
 */
export const PROPERTY_FIELDS = ['extension', 'provider', 'model', 'version', 'env', 'target'] as const satisfies readonly (keyof EngineModel & keyof Frontmatter)[];

/** What a read frontmatter and a write model have in common. */
export type NoteHead = Pick<EngineModel, 'artifactType' | 'title' | 'description' | 'tags' | typeof PROPERTY_FIELDS[number]>;

/**
 * Deepest value accepted. Above the 6 levels the engine allows, so that it answers itself (`vks.limit`,
 * with the name of the variable). Below the 128 at which its parser gives up on the whole line: that
 * reply has no id and ends the session.
 */
const MAX_DEPTH = 100;

/**
 * Says whether an untrusted value has a wire shape that several adapters read. Field types only: an
 * unknown field passes, as the protocol asks. No method throws.
 *
 * Pattern: Specification
 *
 * @example
 * WireShape.isWritten({ path: 'Notes/a.md', hash: 'ec08' }); // true
 */
export class WireShape {
	/**
	 * Says whether a value is the reply of a write.
	 *
	 * @param value - Anything.
	 * @returns `true` when both fields are strings.
	 * @example
	 * WireShape.isWritten({}); // false
	 */
	static isWritten(value: unknown): value is WriteResult {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['path']) && ShapeGuard.isText(value['hash']);
	}

	/**
	 * Says whether a value has the fields that a read frontmatter and a write model share.
	 *
	 * @param value - Anything.
	 * @returns `true` when it names a type, and every other field of the head is absent or has its type.
	 * @example
	 * WireShape.isNoteHead({ artifactType: 'Invented', title: 5 }); // false
	 */
	static isNoteHead(value: unknown): value is NoteHead & Readonly<Record<string, unknown>> {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['artifactType'])
			&& ['title', 'description', ...PROPERTY_FIELDS].every(key => WireShape.isOptional(value[key], ShapeGuard.isText))
			&& WireShape.isOptional(value['tags'], WireShape.isTextList);
	}

	/**
	 * Says whether a value is a variable as the engine reads it.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is.
	 * @example
	 * WireShape.isVariable({ name: 'VK-a', defaultValue: '' }); // true
	 */
	static isVariable(value: unknown): value is EngineVar {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['name']) && ShapeGuard.isText(value['defaultValue'])
			&& (value['value'] === undefined || WireShape.isValue(value['value']));
	}

	/**
	 * Says whether a value is the value of a variable.
	 *
	 * @param value - Anything.
	 * @param depth - How deep it lies; left out by a caller.
	 * @returns `true` for a text, a list of texts or of records, and a record of values.
	 * @example
	 * WireShape.isValue({ ports: ['80'] }); // true
	 */
	static isValue(value: unknown, depth = 0): value is VksValue {
		if (ShapeGuard.isText(value) || ShapeGuard.isListOf(value, ShapeGuard.isText)) { return true; }
		if (Array.isArray(value)) { return value.every(entry => WireShape.isValueRecord(entry, depth + 1)); }
		return WireShape.isValueRecord(value, depth);
	}

	/**
	 * Says whether a value is an object of values.
	 *
	 * @param value - Anything.
	 * @param depth - How deep it lies; left out by a caller.
	 * @returns `true` when every field is a value.
	 * @example
	 * WireShape.isValueRecord({ 'VK-a': '1' }); // true
	 */
	static isValueRecord(value: unknown, depth = 0): value is Readonly<Record<string, VksValue>> {
		return depth < MAX_DEPTH && ShapeGuard.isRecord(value)
			&& Object.values(value).every(field => WireShape.isValue(field, depth + 1));
	}

	/**
	 * Says whether an optional field is absent or has its type.
	 *
	 * @param value - The field.
	 * @param accepts - The guard of its type.
	 * @returns `true` when it may be read as optional.
	 * @example
	 * WireShape.isOptional(undefined, ShapeGuard.isText); // true
	 */
	static isOptional<T>(value: unknown, accepts: (value: unknown) => value is T): value is T | undefined {
		return value === undefined || accepts(value);
	}

	/**
	 * Says whether a value is a list of texts.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is.
	 * @example
	 * WireShape.isTextList(['a']); // true
	 */
	static isTextList(value: unknown): value is readonly string[] {
		return ShapeGuard.isListOf(value, ShapeGuard.isText);
	}

	/**
	 * Says whether a value is an error of one entry, which a listing sends without params.
	 *
	 * @param value - Anything.
	 * @returns `true` when it has a code, and params of text if any.
	 * @example
	 * WireShape.isEntryError({ code: 'file.too_large' }); // true
	 */
	static isEntryError(value: unknown): value is Pick<EngineErrorData, 'code'> & Partial<EngineErrorData> {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['code']) && WireShape.isOptional(value['params'], ShapeGuard.isTextRecord);
	}
}
