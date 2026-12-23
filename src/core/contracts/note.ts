import type { NoteRef } from '../vault/note-ref.js';
import type { EngineErrorData } from './request-error.js';

/**
 * The value of a variable: a text, a list, a list of records, or a record.
 *
 * @example
 * const v: VariableValue = ['a', 'b'];
 */
export type VariableValue = string | readonly string[] | readonly VariableRecord[] | VariableRecord;

/**
 * A structured value: field name to value.
 *
 * Pattern: DTO
 *
 * @example
 * const r: VariableRecord = { host: 'localhost', ports: ['80', '443'] };
 */
export interface VariableRecord { readonly [field: string]: VariableValue }

/**
 * Variable name to value.
 *
 * @example
 * const values: VariableValues = { 'VK-name': 'world' };
 */
export type VariableValues = Readonly<Record<string, VariableValue>>;

/**
 * One variable of a note with its default; `''` when it has none.
 *
 * Pattern: DTO
 *
 * @example
 * const v: NoteVariable = { name: 'VK-greeting', value: 'hi' };
 */
export interface NoteVariable { readonly name: string; readonly value: VariableValue }

/**
 * One part of a note: its code with the variables of that code. A note of one part has an empty heading.
 *
 * Pattern: DTO
 *
 * @example
 * const b: NoteBlock = { heading: '', description: '', language: 'bash', code: 'npm test', variables: [] };
 */
export interface NoteBlock {
	readonly heading: string;
	readonly description: string;
	/** Fence language; `''` when the note names none. */
	readonly language: string;
	/** `''` in a note whose kind holds variables. */
	readonly code: string;
	/** Empty too when the engine could not read them; a later `update` then rejects `artifact.vars_invalid`. */
	readonly variables: readonly NoteVariable[];
}

/**
 * Fields that only some kinds have, by name, such as `extension` or `target`. An empty one is absent.
 * The engine decides which a kind may have.
 *
 * @example
 * const p: NoteProperties = { extension: 'tsx' };
 */
export type NoteProperties = Readonly<Record<string, string | readonly string[]>>;

/**
 * How a note lies on disk. Opaque: hand back what a read gave, never build or read one.
 *
 * @example
 * await client.artifacts.update(note.ref, { ...note, description: 'New', layout: note.layout });
 */
export type NoteLayout = Readonly<Record<string, unknown>>;

/**
 * What a save writes: the whole content of a note.
 *
 * Pattern: DTO
 *
 * @example
 * const d: NoteDraft = { type: kind.type, title: 'Hello', description: '', tags: [], properties: {}, blocks: [] };
 */
export interface NoteDraft {
	/** The kind, by the name `KindCatalog` lists. */
	readonly type: string;
	/** `''` when there is none. */
	readonly title: string;
	/** `''` when there is none. */
	readonly description: string;
	readonly tags: readonly string[];
	readonly properties: NoteProperties;
	readonly blocks: readonly NoteBlock[];
	/** Absent in a new note. A save of a read note must carry it, or the engine refuses or loses its layout. */
	readonly layout?: NoteLayout;
}

/**
 * A note as read. It is a draft too, so a changed copy can be saved.
 *
 * Pattern: DTO
 *
 * @example
 * const note: Note = await client.artifacts.read('Notes/a.md');
 */
export interface Note extends NoteDraft {
	readonly ref: NoteRef;
	/** File name without its ending. */
	readonly name: string;
	/** Says whether the note lists other notes instead of holding content. */
	readonly isIndex: boolean;
	/** At least one. */
	readonly blocks: readonly NoteBlock[];
	readonly layout: NoteLayout;
}

/**
 * One note of a listing.
 *
 * Pattern: DTO
 *
 * @example
 * const e: NoteEntry = { path: 'Notes/a.md', name: 'a', title: 'A', description: '' };
 */
export interface NoteEntry {
	/** Vault-relative POSIX path, unchecked. */
	readonly path: string;
	/** File name without its ending. */
	readonly name: string;
	/** `''` when there is none. */
	readonly title: string;
	/** `''` when there is none. */
	readonly description: string;
	/** Why the note cannot be read; absent for a good one. */
	readonly error?: EngineErrorData;
}

/**
 * One folder level.
 *
 * Pattern: DTO
 *
 * @example
 * const l: NoteListing = { folders: ['sub'], notes: [] };
 */
export interface NoteListing {
	/** Names, not paths. */
	readonly folders: readonly string[];
	readonly notes: readonly NoteEntry[];
}
