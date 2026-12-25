import * as fs from 'node:fs';
import type { ExecutableProbe } from './binary-locator.js';

/**
 * Asks the filesystem whether a path can be spawned. Never throws. On win32 only `.exe`: a batch
 * file needs a shell (D-34).
 *
 * Pattern: Adapter
 *
 * @example
 * new NodeExecutableProbe().isExecutable('/usr/bin/env'); // true
 */
export class NodeExecutableProbe implements ExecutableProbe {
	/**
	 * Takes the platform whose rules apply.
	 *
	 * @param platform - The host's by default.
	 * @example
	 * new NodeExecutableProbe('win32');
	 */
	constructor(private readonly platform: NodeJS.Platform = process.platform) {}

	/**
	 * @inheritdoc
	 *
	 * @param absPath - An absolute path.
	 * @returns `true` for a regular file with the X bit; on win32 for an `.exe` file.
	 * @example
	 * probe.isExecutable('/etc/hosts'); // false
	 */
	isExecutable(absPath: string): boolean {
		const windows = this.platform === 'win32';
		try {
			if ((windows && !absPath.toLowerCase().endsWith('.exe')) || !fs.statSync(absPath).isFile()) {
				return false;
			}
			if (!windows) {
				fs.accessSync(absPath, fs.constants.X_OK);
			}
			return true;
		} catch {
			return false;
		}
	}
}
