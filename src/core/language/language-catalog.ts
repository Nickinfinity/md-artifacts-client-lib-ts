import type { LanguageTables } from './language-tables.js';

/** An unmapped id matching this is safe to use verbatim as a file extension. */
const FILENAME_SAFE_EXTENSION = /^[a-z0-9]+$/;

/**
 * Answers every question about language ids: fence, canonical id and file extension. No method
 * throws, and only a table's own keys count, so `constructor` is not a language.
 *
 * Pattern: Registry
 *
 * @example
 * const catalog = new LanguageCatalog(LANGUAGE_TABLES);
 */
export class LanguageCatalog {
	/**
	 * Keeps the tables every lookup reads.
	 *
	 * @param tables - The alias, fence and extension data.
	 * @example
	 * new LanguageCatalog(LANGUAGE_TABLES);
	 */
	constructor(private readonly tables: LanguageTables) {}

	/**
	 * Gives the fence info-string to write for a `languageId`.
	 *
	 * @param id - A `languageId`.
	 * @returns The fence info-string, or `id` unchanged when the table has no row.
	 * @example
	 * catalog.toFence('typescriptreact'); // 'tsx'
	 */
	toFence(id: string): string {
		return this.lookup(this.tables.fence, id) ?? id;
	}

	/**
	 * Turns a raw fence info-string into a canonical `languageId`, without checking that the host
	 * knows it.
	 *
	 * @param raw - A fence info-string, in any case.
	 * @returns The aliased id, otherwise `raw` in lower case.
	 * @example
	 * catalog.normalize('JS'); // 'javascript'
	 */
	normalize(raw: string): string {
		const lower = raw.toLowerCase();
		return this.lookup(this.tables.alias, lower) ?? lower;
	}

	/**
	 * Picks the first candidate that names a known language. Generic fences are skipped.
	 *
	 * @param candidates - Fence or frontmatter languages, best first.
	 * @param known - The `languageId`s the host has.
	 * @returns That canonical id, or `plaintext`.
	 * @example
	 * catalog.resolve(['code', 'py'], ['python']); // 'python'
	 */
	resolve(candidates: readonly (string | undefined)[], known: readonly string[]): string {
		for (const candidate of candidates) {
			if (candidate === undefined || this.tables.genericFences.has(candidate.toLowerCase())) {
				continue;
			}
			const id = this.normalize(candidate);
			if (known.includes(id)) {
				return id;
			}
		}
		return 'plaintext';
	}

	/**
	 * Gives a file extension for a canonical `languageId`.
	 *
	 * @param id - A canonical `languageId`.
	 * @returns The table's extension, else `id` itself when filename-safe, else `txt`.
	 * @example
	 * catalog.extension('csharp'); // 'cs'
	 */
	extension(id: string): string {
		return this.lookup(this.tables.extension, id) ?? (FILENAME_SAFE_EXTENSION.test(id) ? id : 'txt');
	}

	/**
	 * Reads a row by own key only.
	 *
	 * @param table - One of the tables.
	 * @param key - The key, from untrusted input.
	 * @returns The row, or `undefined` when the table itself does not hold `key`.
	 * @example
	 * this.lookup(this.tables.alias, 'constructor'); // undefined
	 */
	private lookup(table: Readonly<Record<string, string>>, key: string): string | undefined {
		return Object.hasOwn(table, key) ? table[key] : undefined;
	}
}
