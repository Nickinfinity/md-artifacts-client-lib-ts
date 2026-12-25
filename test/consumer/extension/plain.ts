import * as fs from 'node:fs';
import * as path from 'node:path';
import { MdaClientFactory } from 'md-artifacts-client-lib-ts/core';
import { ExtensionApp } from 'md-artifacts-client-lib-ts/vscode';

/**
 * Uses no feature.
 *
 * @returns The files of the package that this extension loaded, as paths under `dist/src/`.
 * @example
 * activate(); // ['core/index.js', …]
 */
export function activate(): readonly string[] {
	if (typeof MdaClientFactory !== 'function' || typeof ExtensionApp !== 'function') { throw new Error('an entry point is empty'); }
	const start = path.join(fs.realpathSync(__dirname), 'node_modules');
	return Object.keys(require.cache).filter(file => file.startsWith(start)).map(file => file.split(path.join('dist', 'src', '/'))[1] ?? file);
}
