import type { NoteVariable, VariableValue, VariableValues } from '../../contracts/note.js';
import type { EngineErrorData } from '../../contracts/request-error.js';
import type { NoteRef } from '../../vault/note-ref.js';

/**
 * Names one set of a variables file: its position, with its heading as a cross-check.
 *
 * Pattern: DTO
 *
 * @example
 * const s: VariableSetRef = { index: 0, heading: 'Dev' };
 */
export interface VariableSetRef { readonly index: number; readonly heading: string }

/**
 * One set of a variables file.
 *
 * Pattern: DTO
 *
 * @example
 * const s: VariableSet = { index: 0, heading: 'Dev', description: '', variables: [] };
 */
export interface VariableSet extends VariableSetRef {
	readonly description: string;
	readonly variables: readonly NoteVariable[];
	/** Why the set cannot be read. */
	readonly error?: EngineErrorData;
}

/**
 * One variables file.
 *
 * Pattern: DTO
 *
 * @example
 * const f: VariablesFile = { path: 'Values/dev.md', name: 'dev', title: 'Dev', description: '', tags: [], hasSets: false, sets: [] };
 */
export interface VariablesFile {
	/** Vault-relative POSIX path, unchecked. */
	readonly path: string;
	/** File name without its ending. */
	readonly name: string;
	/** `''` when there is none. */
	readonly title: string;
	/** `''` when there is none. */
	readonly description: string;
	readonly tags: readonly string[];
	/**
	 * `true` when the file has headed sets: an edit then names one. Without, the variables are in one set
	 * with an empty heading, and an edit names none.
	 */
	readonly hasSets: boolean;
	readonly sets: readonly VariableSet[];
	/** Why the file cannot be read. */
	readonly error?: EngineErrorData;
}

/**
 * What a set would change in the values at hand.
 *
 * Pattern: DTO
 *
 * @example
 * const a: AppliedSet = { values: { 'VK-a': '1' }, changes: [{ name: 'VK-a', before: '', after: '1', action: 'filled' }] };
 */
export interface AppliedSet {
	readonly values: VariableValues;
	/** `before` is `''` for a variable that had no value. */
	readonly changes: readonly {
		readonly name: string; readonly before: VariableValue; readonly after: VariableValue;
		readonly action: 'filled' | 'overridden' | 'kept';
	}[];
}

/**
 * Files of variables and the sets in them.
 *
 * Every method rejects only with `EngineRequestError`: a code below, a `client.*` code, one about the
 * vault, or `artifact.bad_path`. Every edit takes the last `NoteRef` of the file and returns the next
 * one; it rejects with `file.conflict` when the file is newer, and with `artifact.vars_invalid` or
 * `artifact.not_serializable` when it cannot be rewritten. A write that rejects with an engine code
 * changed nothing. No method asks the user, retries or caches.
 *
 * `set` is `undefined` for a file without sets; `artifact.block_not_found` refuses one that is gone.
 *
 * Pattern: Adapter (target)
 *
 * @example
 * const variables = client.use(new VariablesFeature());
 */
export interface VariablesGateway {
	/**
	 * Lists every variables file with its content.
	 *
	 * @returns The files. One that cannot be read has an `error` and does not fail the call.
	 * @example
	 * const good = (await variables.list()).filter(file => file.error === undefined);
	 */
	list(): Promise<readonly VariablesFile[]>;

	/**
	 * Makes an empty file, named after its title. Never overwrites.
	 *
	 * @param title - The title.
	 * @returns The new file.
	 * @throws {EngineRequestError} `file.exists`, `vars.bad_title`, `naming.*`.
	 * @example
	 * const ref = await variables.createFile('Local dev');
	 */
	createFile(title: string): Promise<NoteRef>;

	/**
	 * Makes a file that holds the given values. Never overwrites.
	 *
	 * @param file - Its title, description, tags and values.
	 * @returns The new file.
	 * @throws {EngineRequestError} `file.exists`, `vars.bad_title`, `vars.bad_name`, `naming.*`, `vks.*`.
	 * @example
	 * await variables.saveValues({ title: 'Dev', description: '', tags: [], values: { 'VK-a': '1' } });
	 */
	saveValues(file: {
		readonly title: string; readonly description: string; readonly tags: readonly string[]; readonly values: VariableValues;
	}): Promise<NoteRef>;

	/**
	 * Replaces the tags of a file.
	 *
	 * @param ref - The last read or write of the file.
	 * @param tags - All its tags.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `artifact.unrepresentable`.
	 * @example
	 * await variables.setTags(ref, ['api']);
	 */
	setTags(ref: NoteRef, tags: readonly string[]): Promise<NoteRef>;

	/**
	 * Adds an empty set at the end.
	 *
	 * @param ref - The last read or write of the file.
	 * @param heading - Its heading.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `vars.subset_exists`, `vars.bad_heading`, `artifact.unrepresentable`.
	 * @example
	 * await variables.addSet(ref, 'Stage');
	 */
	addSet(ref: NoteRef, heading: string): Promise<NoteRef>;

	/**
	 * Renames a set.
	 *
	 * @param ref - The last read or write of the file.
	 * @param set - The set.
	 * @param heading - Its new heading.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `vars.subset_exists`, `vars.bad_heading`.
	 * @example
	 * await variables.renameSet(ref, { index: 0, heading: 'Dev' }, 'Local');
	 */
	renameSet(ref: NoteRef, set: VariableSetRef, heading: string): Promise<NoteRef>;

	/**
	 * Replaces the description of a set.
	 *
	 * @param ref - The last read or write of the file.
	 * @param set - The set.
	 * @param description - The text; `''` removes it.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `vars.untitled_description`.
	 * @example
	 * await variables.describeSet(ref, { index: 0, heading: 'Dev' }, 'My machine');
	 */
	describeSet(ref: NoteRef, set: VariableSetRef, description: string): Promise<NoteRef>;

	/**
	 * Deletes a set with its variables.
	 *
	 * @param ref - The last read or write of the file.
	 * @param set - The set.
	 * @returns The next reference.
	 * @example
	 * await variables.deleteSet(ref, { index: 0, heading: 'Dev' });
	 */
	deleteSet(ref: NoteRef, set: VariableSetRef): Promise<NoteRef>;

	/**
	 * Adds a variable.
	 *
	 * @param ref - The last read or write of the file.
	 * @param set - Its set.
	 * @param variable - Its name and value.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `vars.var_exists`, `vars.bad_name`, `vks.*`.
	 * @example
	 * await variables.addVariable(ref, undefined, { name: 'VK-host', value: 'localhost' });
	 */
	addVariable(ref: NoteRef, set: VariableSetRef | undefined, variable: NoteVariable): Promise<NoteRef>;

	/**
	 * Gives a variable another value.
	 *
	 * @param ref - The last read or write of the file.
	 * @param set - Its set.
	 * @param variable - Its name and new value.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `vars.var_not_found`, `vks.*`.
	 * @example
	 * await variables.setVariable(ref, undefined, { name: 'VK-host', value: '10.0.0.1' });
	 */
	setVariable(ref: NoteRef, set: VariableSetRef | undefined, variable: NoteVariable): Promise<NoteRef>;

	/**
	 * Renames a variable.
	 *
	 * @param ref - The last read or write of the file.
	 * @param set - Its set.
	 * @param name - Its name.
	 * @param newName - Its new name.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `vars.var_not_found`, `vars.var_exists`, `vars.bad_name`.
	 * @example
	 * await variables.renameVariable(ref, undefined, 'VK-host', 'VK-server');
	 */
	renameVariable(ref: NoteRef, set: VariableSetRef | undefined, name: string, newName: string): Promise<NoteRef>;

	/**
	 * Deletes a variable.
	 *
	 * @param ref - The last read or write of the file.
	 * @param set - Its set.
	 * @param name - Its name.
	 * @returns The next reference.
	 * @throws {EngineRequestError} `vars.var_not_found`.
	 * @example
	 * await variables.deleteVariable(ref, undefined, 'VK-host');
	 */
	deleteVariable(ref: NoteRef, set: VariableSetRef | undefined, name: string): Promise<NoteRef>;

	/**
	 * Lays a set over the values at hand. Changes no file.
	 *
	 * @param path - Vault-relative path of the file.
	 * @param set - The set.
	 * @param values - The values at hand.
	 * @returns The merged values with every change.
	 * @throws {EngineRequestError} `artifact.vars_invalid`, `vks.*`.
	 * @example
	 * const { changes } = await variables.apply('Values/dev.md', undefined, { 'VK-host': '' });
	 */
	apply(path: string, set: VariableSetRef | undefined, values: VariableValues): Promise<AppliedSet>;
}
