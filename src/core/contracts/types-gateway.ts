/**
 * One artifact type in the selected vault.
 *
 * Pattern: DTO
 *
 * @example
 * const s: TypeStatus = { type: kind.type, enabled: true, dirExists: true };
 */
export interface TypeStatus {
	readonly type: string;
	readonly enabled: boolean;
	/** Says whether its folder is there. */
	readonly dirExists: boolean;
}

/**
 * Which artifact types the selected vault uses. What a type can do is in `KindCatalog`.
 * Every method rejects only with `EngineRequestError`: a code below, or a `client.*` code.
 *
 * Pattern: Adapter (target)
 *
 * @example
 * const on = (await client.types.list()).filter(row => row.enabled);
 */
export interface TypesGateway {
	/**
	 * Lists every type the engine knows, switched off ones too.
	 *
	 * @returns One row per type, in the engine's order.
	 * @throws {EngineRequestError} `vault.not_selected`, `config.invalid`.
	 * @example
	 * await client.types.list();
	 */
	list(): Promise<readonly TypeStatus[]>;

	/**
	 * Switches a type on or off. On makes its folder; off never deletes anything.
	 *
	 * @param type - The type.
	 * @param enabled - The new state.
	 * @returns Nothing: ask `list` for the new state.
	 * @throws {EngineRequestError} `vault.not_selected`, `config.invalid`; `op.bad_request` for an
	 * unknown type.
	 * @example
	 * await client.types.setEnabled(kind.type, false);
	 */
	setEnabled(type: string, enabled: boolean): Promise<void>;
}
