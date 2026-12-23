import * as path from 'node:path';
import { EngineRequestError } from '../contracts/request-error.js';

/**
 * What no vault path holds. A backslash and NUL are refused on every platform, though macOS and
 * Linux accept both in a file name. On Windows `:` is refused too: there it names a drive or a
 * file stream, never a note.
 */
const REFUSED = path.sep === '\\' ? /[\\\0:]/ : /[\\\0]/;

/**
 * A vault-relative POSIX path of one or more segments, contained in its vault, and the only place
 * that turns a wire path into an absolute one. The check is lexical: a caller that needs symlink
 * safety runs `realpath` on both sides first.
 *
 * Pattern: Value Object
 *
 * `absolute` is the root plus `relative`: the file's place while its type has the default location.
 * It does not follow a type location (engine 2.5 and later, D-26).
 *
 * @example
 * VaultPath.fromRelative('Snippets/a.md', '/v').absolute; // '/v/Snippets/a.md'
 */
export class VaultPath {
	/**
	 * Private, so a refused path never has an `absolute`.
	 *
	 * @param relative - Vault-relative POSIX path.
	 * @param absolute - The same file, absolute.
	 * @example
	 * new VaultPath('a.md', '/v/a.md');
	 */
	private constructor(readonly relative: string, readonly absolute: string) {}

	/**
	 * Reads an untrusted vault-relative path, such as engine output. It rejects, never sanitises.
	 *
	 * @param relative - Anything; only a string in normal form passes.
	 * @param vaultRoot - Absolute vault root.
	 * @returns The path inside the vault.
	 * @throws {EngineRequestError} `client.protocol`, with `params.path`: the refused string, or
	 * only the type of a value that is no string, such as `(number)`.
	 * @example
	 * VaultPath.fromRelative('a.md', '/v').relative; // 'a.md'
	 */
	static fromRelative(relative: unknown, vaultRoot: string): VaultPath {
		if (typeof relative !== 'string') {
			// Never `String(value)`: the value's own `toString` may not be callable.
			throw EngineRequestError.client('client.protocol', { path: `(${typeof relative})` });
		}
		const found = VaultPath.fromAbsolute(path.resolve(vaultRoot, relative), vaultRoot);
		// Anything `resolve` rewrote (`..`, `.`, `//`, a leading `/`) no longer equals the input.
		if (found?.relative !== relative) {
			throw EngineRequestError.client('client.protocol', { path: relative });
		}
		return found;
	}

	/**
	 * Reads a path of this machine.
	 *
	 * @param absPath - Absolute filesystem path.
	 * @param vaultRoot - Absolute vault root.
	 * @returns `undefined` for the root itself, a path outside it, or a name the vault refuses.
	 * @example
	 * VaultPath.fromAbsolute('/v', '/v'); // undefined
	 */
	static fromAbsolute(absPath: string, vaultRoot: string): VaultPath | undefined {
		if (!VaultPath.isWithin(vaultRoot, absPath)) { return undefined; }
		const absolute = path.resolve(absPath);
		const relative = path.relative(path.resolve(vaultRoot), absolute).split(path.sep).join('/');
		return relative === '' || REFUSED.test(relative) ? undefined : new VaultPath(relative, absolute);
	}

	/**
	 * The containment rule. Both sides must be absolute, else the current folder would decide
	 * (D-28); then both are resolved. A sibling that shares a name prefix is not contained.
	 *
	 * @param root - Trusted root folder.
	 * @param candidate - Untrusted path to test against it.
	 * @returns `true` when the candidate is the root itself or sits beneath it. Never throws.
	 * @example
	 * VaultPath.isWithin('/vault', '/vault-backup/a.md'); // false
	 */
	static isWithin(root: string, candidate: string): boolean {
		if (!path.isAbsolute(root) || !path.isAbsolute(candidate)) { return false; }
		const base = path.resolve(root);
		const target = path.resolve(candidate);
		return target === base || target.startsWith(base.endsWith(path.sep) ? base : base + path.sep);
	}
}
