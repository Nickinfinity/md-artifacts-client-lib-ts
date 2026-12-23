import * as fs from 'node:fs';
import * as path from 'node:path';
import { SourceUnit } from '../../src/testing/index.js';

/**
 * Lists the declaration files that a consumer reaches from one entry point. `LayerRule` judges one
 * import at a time; this follows them all.
 *
 * Pattern: Iterator
 *
 * @example
 * new DeclarationGraph(path.resolve('dist/src')).reachedFrom('core/index.d.ts');
 */
export class DeclarationGraph {
	/**
	 * Takes the folder of the emitted declarations.
	 *
	 * @param root - Absolute path.
	 * @example
	 * new DeclarationGraph(path.resolve('dist/src'));
	 */
	constructor(private readonly root: string) {}

	/**
	 * Follows every relative import, re-export and `import()` type. Throws when a file is missing.
	 *
	 * @param entry - POSIX path under the root.
	 * @returns The reached files, the entry first.
	 * @example
	 * graph.reachedFrom('core/index.d.ts').includes('core/contracts/log-sink.d.ts'); // true
	 */
	reachedFrom(entry: string): readonly string[] {
		// A `Set` also yields what is added while it is iterated.
		const reached = new Set([entry]);
		for (const file of reached) {
			this.targets(file).forEach(target => reached.add(target));
		}
		return [...reached];
	}

	/**
	 * Lists the declaration files that one file names.
	 *
	 * @param file - POSIX path under the root.
	 * @returns Their paths; packages are left out.
	 * @example
	 * this.targets('core/index.d.ts');
	 */
	private targets(file: string): string[] {
		return new SourceUnit(file, fs.readFileSync(path.join(this.root, file), 'utf8')).imports.flatMap(({ specifier }) =>
			specifier?.startsWith('.')
				? [path.posix.join(path.posix.dirname(file), specifier).replace(/\.js$/, '.d.ts')]
				: []);
	}
}
