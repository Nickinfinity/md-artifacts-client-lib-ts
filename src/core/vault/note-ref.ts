/**
 * Which note, in which state: its vault path with the hash of the content last read or written. Every
 * write takes one, so a write over a newer file is refused with `file.conflict`, never merged.
 *
 * The path is what the engine sent, unchecked: `VaultPath.fromRelative` comes before any I/O of your own.
 *
 * Pattern: Value Object
 *
 * @example
 * const { ref } = await client.artifacts.read('Notes/a.md');
 */
export class NoteRef {
	/**
	 * Takes both parts.
	 *
	 * @param path - Vault-relative POSIX path.
	 * @param hash - Content hash; opaque.
	 * @example
	 * new NoteRef('Notes/a.md', 'ec08');
	 */
	constructor(readonly path: string, readonly hash: string) {}

	/**
	 * The same note after a write.
	 *
	 * @param hash - The hash of the new content.
	 * @returns A new reference; this one stays as it is.
	 * @example
	 * ref.next('7aa3').path === ref.path; // true
	 */
	next(hash: string): NoteRef {
		return new NoteRef(this.path, hash);
	}
}
