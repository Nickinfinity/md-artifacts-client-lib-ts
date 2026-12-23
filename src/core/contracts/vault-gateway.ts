/**
 * What a folder would be as a vault.
 *
 * Pattern: DTO
 *
 * @example
 * const r: VaultReport = { isObsidianVault: true, missingDefaults: [] };
 */
export interface VaultReport {
	readonly isObsidianVault: boolean;
	/** Types that are on by default and have no folder yet: `select` with `createDefaults` makes them. */
	readonly missingDefaults: readonly string[];
}

/**
 * The vault the engine works on. Its choice outlives this client: the engine keeps it for the user.
 * Every method rejects only with `EngineRequestError`: a code below, or a `client.*` code.
 *
 * Pattern: Adapter (target)
 *
 * @example
 * const root = await client.vault.current();
 */
export interface VaultGateway {
	/**
	 * Asks which vault is selected.
	 *
	 * @returns Its absolute path; `undefined` when there is none, or the last one is gone. Never
	 * rejects for a missing vault.
	 * @example
	 * if (await client.vault.current() === undefined) { openSettings(); }
	 */
	current(): Promise<string | undefined>;

	/**
	 * Looks at a folder. Changes nothing.
	 *
	 * @param path - Absolute path.
	 * @returns The report, also for a folder that is no vault.
	 * @throws {EngineRequestError} `path.not_found`, `path.not_dir`; `op.bad_request` for a relative path.
	 * @example
	 * (await client.vault.inspect('/v')).isObsidianVault;
	 */
	inspect(path: string): Promise<VaultReport>;

	/**
	 * Selects a vault, for this client and for later ones.
	 *
	 * @param path - Absolute path.
	 * @param options - `createDefaults` also makes the missing folders of the default types.
	 * @returns The absolute path as the engine spells it: use it from here on.
	 * @throws {EngineRequestError} `vault.not_obsidian`, `path.not_found`, `path.not_dir`,
	 * `config.invalid`; `op.bad_request` for a relative path.
	 * @example
	 * const root = await client.vault.select('/v', { createDefaults: true });
	 */
	select(path: string, options: { readonly createDefaults: boolean }): Promise<string>;
}
