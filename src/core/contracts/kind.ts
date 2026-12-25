/**
 * Where a kind is offered; `all` stands for every place.
 *
 * @example
 * const c: KindContext = 'editor';
 */
export type KindContext = 'editor' | 'terminal' | 'explorer' | 'all';

/**
 * The facts of one artifact type. Code asks for a fact, never for a type by its name.
 *
 * Pattern: DTO
 *
 * @example
 * kinds.list().filter(kind => kind.writesFile);
 */
export interface Kind {
	/** Its name, as `NoteDraft.type` takes it. */
	readonly type: string;
	/** Its folder: one name, the first segment of every path of the kind. */
	readonly dir: string;
	readonly contexts: readonly KindContext[];
	/** Says whether a new vault has the kind switched on. */
	readonly defaultEnabled: boolean;
	/** Says whether a note becomes a whole file, not a text to insert. */
	readonly writesFile: boolean;
	/** The property that names that file: whole, or its extension only. */
	readonly outputNameKey?: 'target' | 'extension';
	/** Says whether a note may have several blocks. */
	readonly multiBlock: boolean;
	/**
	 * What the blocks hold: code with its variables, or variables only. `other` is a kind whose notes
	 * `ArtifactGateway` lists and deletes, but whose content it neither reads nor writes.
	 */
	readonly content: 'code' | 'variables' | 'other';
	/** Who picks the fence language: the user, or the kind, shown or hidden. Absent without code. */
	readonly language?: { readonly mode: 'free' | 'locked' | 'hidden'; readonly default: string };
}
