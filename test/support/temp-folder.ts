import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

/**
 * One temporary folder with its files. It is made at construction and lives until `remove`.
 *
 * Pattern: Repository
 *
 * @example
 * const folder = new TempFolder();
 */
export class TempFolder {
	/** Absolute path of the folder. */
	readonly root: string = fs.mkdtempSync(path.join(os.tmpdir(), 'mda-test-'));

	/**
	 * Writes one file, with its parent folders.
	 *
	 * @param file - Path under the folder.
	 * @param text - Content; empty by default.
	 * @param mode - Permission bits; the default of the platform when left out.
	 * @returns The absolute path of the file.
	 * @example
	 * folder.write('bin/mda', '#!/bin/sh\n', 0o755);
	 */
	write(file: string, text = '', mode?: number): string {
		const target = path.join(this.root, file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, text);
		if (mode !== undefined) {
			// The mode of writeFile passes through the umask; chmod does not.
			fs.chmodSync(target, mode);
		}
		return target;
	}

	/**
	 * Removes the folder with everything in it.
	 *
	 * @example
	 * teardown(() => folder.remove());
	 */
	remove(): void {
		fs.rmSync(this.root, { recursive: true, force: true });
	}
}
