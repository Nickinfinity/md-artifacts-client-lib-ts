import type { NoteDraft, VariableValues } from '../../contracts/note.js';
import type { EngineErrorData } from '../../contracts/request-error.js';

/**
 * A final text.
 *
 * Pattern: DTO
 *
 * @example
 * const r: RenderResult = { text: 'echo hi', warnings: [], containsEscape: false };
 */
export interface RenderResult {
	readonly text: string;
	/** What did not resolve, as `render.*` codes. */
	readonly warnings: readonly EngineErrorData[];
	/** `true` when the text holds a terminal control: never send it to a terminal then. */
	readonly containsEscape: boolean;
}

/**
 * A file that was written.
 *
 * Pattern: DTO
 *
 * @example
 * const f: WrittenFile = { path: 'src/Button.tsx', warnings: [], containsEscape: false };
 */
export interface WrittenFile extends Omit<RenderResult, 'text'> {
	/** POSIX path under the workspace, unchecked. */
	readonly path: string;
}

/**
 * Where a file goes.
 *
 * Pattern: DTO
 *
 * @example
 * const t: FileTarget = { workspaceRoot: '/w', folder: 'src', fileName: 'Button.tsx' };
 */
export interface FileTarget {
	/** Absolute path. */
	readonly workspaceRoot: string;
	/** POSIX path under the workspace; `''` for the workspace itself. */
	readonly folder: string;
	readonly fileName: string;
	/** The hash of the file to replace: `actual` of the `file.exists` the user answered. */
	readonly replaces?: string;
}

/**
 * A text that becomes a new note.
 *
 * Pattern: DTO
 *
 * @example
 * const s: DraftSource = { from: 'selection', type: kind.type, text: 'x', languageId: 'typescript' };
 */
export interface DraftSource {
	readonly from: 'selection' | 'file' | 'terminal';
	/** The kind of the new note. */
	readonly type: string;
	readonly text: string;
	/** The editor's name of the language. */
	readonly languageId?: string;
	/** The file's name without folders; needed when `from` is `file`. */
	readonly fileName?: string;
}

/**
 * Turns a note into its final text or file, and a text into the draft of a note.
 *
 * Every method rejects only with `EngineRequestError`: a code below, a `client.*` code, or, for a
 * method that reads a note, one about the vault or `artifact.bad_path`. `vks.*` and `render.limit`
 * refuse values or text that cannot be rendered. No method asks the user, retries or caches.
 *
 * Pattern: Adapter (target)
 *
 * @example
 * const rendering = client.use(new RenderingFeature());
 */
export interface RenderGateway {
	/**
	 * Renders code of a note. Changes nothing.
	 *
	 * @param path - Vault-relative path of the note, whose defaults count.
	 * @param request - `code` as the user sees it, which may differ from the note's; the `values` typed;
	 * `block` for a note of several.
	 * @returns The text. Check `containsEscape` before it reaches a terminal.
	 * @throws {EngineRequestError} `path.not_found`, `artifact.block_not_found`.
	 * @example
	 * await rendering.note(note.ref.path, { code: 'echo <VK-a>', values: { 'VK-a': '1' } });
	 */
	note(path: string, request: { readonly code: string; readonly values: VariableValues; readonly block?: number }): Promise<RenderResult>;

	/**
	 * Renders a text that belongs to no note. Changes nothing.
	 *
	 * @param text - The text with its variables.
	 * @param values - Their values; one that is missing or `''` keeps its variable in the text.
	 * @returns The text.
	 * @example
	 * await rendering.text('echo <VK-a>', { 'VK-a': '1' });
	 */
	text(text: string, values: VariableValues): Promise<RenderResult>;

	/**
	 * Renders a note into a workspace file. Overwrites only the file that `replaces` names.
	 *
	 * @param path - Vault-relative path of the note.
	 * @param target - Where it goes.
	 * @param request - The `values` typed; `block` for a note of several.
	 * @returns The file.
	 * @throws {EngineRequestError} `file.exists` with `actual`, the hash of the file in the way, when it
	 * can be read; `file.conflict` when that file is no longer the one of `replaces`; `path.*` for a
	 * folder that is refused or lies outside the workspace; `naming.*` for a refused file name;
	 * `artifact.not_whole_file`, `artifact.is_index`, `artifact.multi_block`, `artifact.block_not_found`.
	 * @example
	 * await rendering.writeFile(note.ref.path, target, { values: {} });
	 */
	writeFile(path: string, target: FileTarget, request: { readonly values: VariableValues; readonly block?: number }): Promise<WrittenFile>;

	/**
	 * Turns a text into the draft of a note. Needs no vault and changes nothing.
	 *
	 * @param source - The text and where it comes from.
	 * @returns A draft of one block, without a title.
	 * @throws {EngineRequestError} `file.too_large`; `naming.*` for a refused file name; `op.bad_request`
	 * for an unknown type or a missing `fileName`.
	 * @example
	 * const draft = await rendering.draftFrom({ from: 'terminal', type: kind.type, text: 'ls' });
	 */
	draftFrom(source: DraftSource): Promise<NoteDraft>;
}
