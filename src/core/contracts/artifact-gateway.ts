import type { NoteRef } from '../vault/note-ref.js';
import type { Note, NoteDraft, NoteListing } from './note.js';

/**
 * The notes of every kind. `list` and `delete` take any; the methods that read or write content reject
 * `artifact.unsupported_type` for a kind whose content is `other`.
 *
 * Every method rejects only with `EngineRequestError`: a code below, a `client.*` code, one about the
 * vault (`vault.not_selected`, `vault.unavailable`, `config.invalid`), or `artifact.bad_path` for a
 * path that is no note of a kind. A write that rejects with an engine code changed nothing. No method
 * asks the user, retries or caches.
 *
 * Pattern: Adapter (target)
 *
 * @example
 * const note = await client.artifacts.read('Notes/a.md');
 */
export interface ArtifactGateway {
	/**
	 * Lists one folder level of a kind.
	 *
	 * @param type - The kind.
	 * @param folder - POSIX path under the folder of the kind; its top when left out.
	 * @returns The level. A note that cannot be read has an `error` and does not fail the call. A kind
	 * without a folder lists nothing.
	 * @throws {EngineRequestError} `path.not_found` for a folder that is gone; `op.bad_request` for an
	 * unknown type.
	 * @example
	 * await client.artifacts.list(kind.type, 'sub');
	 */
	list(type: string, folder?: string): Promise<NoteListing>;

	/**
	 * Reads one note.
	 *
	 * @param path - Vault-relative POSIX path.
	 * @returns The note with the reference its next write needs.
	 * @throws {EngineRequestError} `path.not_found`, `file.too_large`; `client.protocol` when this client does
	 * not understand the facts of the note's type.
	 * @example
	 * const { ref, blocks } = await client.artifacts.read('Notes/a.md');
	 */
	read(path: string): Promise<Note>;

	/**
	 * Writes a new note. Never overwrites.
	 *
	 * @param path - Vault-relative POSIX path, in the folder of `draft.type`.
	 * @param draft - The content. Blocks of a kind with `content: 'variables'` hold no code.
	 * @returns The reference of the new note.
	 * @throws {EngineRequestError} `file.exists`, with `actual`, the hash of the file in the way, when
	 * it can be read; `naming.*` for a refused file name; `artifact.title_mismatch` for a title that must
	 * be the file name and is not; `artifact.unrepresentable` and `vks.*` for content no note can hold.
	 * @example
	 * const ref = await client.artifacts.create('Notes/a.md', draft);
	 */
	create(path: string, draft: NoteDraft): Promise<NoteRef>;

	/**
	 * Replaces the whole content of a note. Never moves its file: an engine that binds the title to the
	 * file name refuses another title with `artifact.title_mismatch`.
	 *
	 * @param ref - The last read or write of the note.
	 * @param draft - The content, with the `layout` of the read.
	 * @returns The next reference; the old one is stale.
	 * @throws {EngineRequestError} `file.conflict` when the file is no longer the one of `ref`;
	 * `path.not_found`; `artifact.not_serializable`, `artifact.vars_invalid`,
	 * `artifact.unrepresentable` and `vks.*` for a note or content that cannot be rewritten.
	 * @example
	 * const next = await client.artifacts.update(note.ref, { ...note, description: 'New' });
	 */
	update(ref: NoteRef, draft: NoteDraft): Promise<NoteRef>;

	/**
	 * Changes the description only; every other byte stays.
	 *
	 * @param ref - The last read or write of the note.
	 * @param description - The text; `''` removes it.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `file.conflict`, `path.not_found`, `artifact.not_serializable`,
	 * `artifact.unrepresentable`.
	 * @example
	 * await client.artifacts.patchDescription(note.ref, 'Says hello');
	 */
	patchDescription(ref: NoteRef, description: string): Promise<NoteRef>;

	/**
	 * Changes the code of one block only; every other byte stays.
	 *
	 * @param ref - The last read or write of the note.
	 * @param code - The new code.
	 * @param block - Which block, for a note of several: its index, with its heading as a cross-check.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `file.conflict`, `path.not_found`, `artifact.block_not_found`,
	 * `artifact.unrepresentable`; `artifact.not_serializable` for a note that only `update` can change.
	 * @example
	 * await client.artifacts.patchCode(note.ref, 'npm test', { index: 1, heading: 'Dev' });
	 */
	patchCode(ref: NoteRef, code: string, block?: { readonly index: number; readonly heading: string }): Promise<NoteRef>;

	/**
	 * Deletes a note for good.
	 *
	 * @param ref - The last read or write of the note.
	 * @returns Nothing.
	 * @throws {EngineRequestError} `file.conflict`, `path.not_found`.
	 * @example
	 * await client.artifacts.delete(note.ref);
	 */
	delete(ref: NoteRef): Promise<void>;
}
