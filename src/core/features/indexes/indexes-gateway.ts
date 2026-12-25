import type { EngineErrorData } from '../../contracts/request-error.js';

/**
 * One folder that an index step offers.
 *
 * Pattern: DTO
 *
 * @example
 * const d: IndexDestination = { folder: 'src/app', mirrored: true };
 */
export interface IndexDestination {
	/** POSIX path under the workspace, `''` for the workspace itself. Unchecked: contain it before any I/O. */
	readonly folder: string;
	/** `true` for the folder that mirrors the index, `false` for one that a note names. */
	readonly mirrored: boolean;
}

/**
 * One note that an index lists.
 *
 * Pattern: DTO
 *
 * @example
 * const s: IndexStep = { link: 'a', path: 'Notes/a.md', destinations: [{ folder: '', mirrored: true }] };
 */
export interface IndexStep {
	/** The link as written in the index. */
	readonly link: string;
	/** Vault-relative POSIX path of the note, unchecked. */
	readonly path: string;
	/** In the engine's order; may be empty for a step to skip. */
	readonly destinations: readonly IndexDestination[];
	/** Why the step must not run. */
	readonly skip?: EngineErrorData;
}

/**
 * The steps of an index, in its order.
 *
 * Pattern: DTO
 *
 * @example
 * const p: IndexPlan = { steps: [], rejected: [] };
 */
export interface IndexPlan {
	readonly steps: readonly IndexStep[];
	/** Links that name no note of the vault, with the code of the reason. */
	readonly rejected: readonly { readonly link: string; readonly code: string }[];
}

/**
 * The notes an index lists, as steps for the consumer to run.
 *
 * Pattern: Adapter (target)
 *
 * @example
 * const indexes = client.use(new IndexFeature());
 */
export interface IndexGateway {
	/**
	 * Plans an index. Changes nothing.
	 *
	 * @param path - Vault-relative path of the index note.
	 * @param options - `mirrorFrom`: the workspace folder the mirrored destinations start at, as a
	 * POSIX path; `''` is the workspace itself.
	 * @returns The plan. A step that cannot run has a `skip` and does not fail the call.
	 * @throws {EngineRequestError} `index.not_index`, `index.limit`, `path.not_found`,
	 * `artifact.bad_path`; `path.*` for a refused `mirrorFrom`; a code about the vault; a `client.*` code.
	 * @example
	 * const { steps } = await indexes.plan(note.ref.path, { mirrorFrom: 'src' });
	 */
	plan(path: string, options: { readonly mirrorFrom: string }): Promise<IndexPlan>;
}
