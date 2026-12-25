import { isBuiltin } from 'node:module';
import { posix } from 'node:path';

import type { RuleViolation, SourceRule } from './source-rule.js';
import { SourceUnit } from './source-unit.js';

/**
 * One layer. `path` is a folder (`core/`) or one file. `mayImport` holds folders (`core/`),
 * packages (`typescript`, subpaths included) and `node:` for every Node built-in.
 *
 * Pattern: DTO
 *
 * @example
 * const core: Layer = { path: 'core/', mayImport: ['node:', 'core/'] };
 */
export interface Layer {
	readonly path: string;
	readonly mayImport: readonly string[];
}

/**
 * An import that the file's layer does not list is a violation; so is a computed specifier, and
 * a file that no layer covers. Of the rows that cover a file, the longest `path` is its layer.
 *
 * Pattern: Specification (concrete)
 *
 * @example
 * new LayerRule([{ path: 'core/', mayImport: ['node:'] }]).check(new SourceUnit('core/a.ts', "import 'vscode';"));
 */
export class LayerRule implements SourceRule {
	readonly name = 'layer';
	private readonly layers: readonly Layer[];

	/**
	 * Takes the table and sorts it, the most specific layer first.
	 *
	 * @param layers - The table, in any order.
	 * @param packageName - This package's own name; `<name>/x` then counts as the folder `x/`.
	 * @example
	 * new LayerRule(layers, 'md-artifacts-client-lib-ts');
	 */
	constructor(layers: readonly Layer[], private readonly packageName?: string) {
		this.layers = [...layers].sort((a, b) => b.path.length - a.path.length);
	}

	/**
	 * Checks one file against its layer.
	 *
	 * @param unit - The file to check.
	 * @returns One entry per refused import; one at line 1 for a file in no layer.
	 * @example
	 * rule.check(new SourceUnit('core/a.ts', 'import(n);'))[0].subject; // '(computed)'
	 */
	check(unit: SourceUnit): readonly RuleViolation[] {
		const layer = this.layers.find(row => unit.within([row.path]));
		if (!layer) {
			return [this.violation(unit, 1, unit.path)];
		}
		return unit.imports
			.filter(({ specifier }) => specifier === undefined || !this.allows(layer, unit.path, specifier))
			.map(({ specifier, line }) => this.violation(unit, line, specifier ?? '(computed)'));
	}

	/**
	 * Says whether a layer may make one import.
	 *
	 * @param layer - The importing file's layer; only its `mayImport` is read.
	 * @param from - Path of the importing file.
	 * @param specifier - The module name as written.
	 * @returns `true` when an entry of `mayImport` covers the import.
	 * @example
	 * this.allows({ path: 'core/', mayImport: ['node:'] }, 'core/a.ts', 'node:fs'); // true
	 */
	private allows({ mayImport }: Layer, from: string, specifier: string): boolean {
		const target = this.targetPath(from, specifier);
		if (target !== undefined) {
			// The trailing `/` lets `../core` match `core/` and keeps `corex/` out.
			return new SourceUnit(`${target}/`, '').within(mayImport);
		}
		if (isBuiltin(specifier)) {
			return mayImport.includes('node:');
		}
		return mayImport.some(name => !name.endsWith('/') && (specifier === name || specifier.startsWith(`${name}/`)));
	}

	/**
	 * Finds where in the scanned root a relative or own-package specifier points.
	 *
	 * @param from - Path of the importing file.
	 * @param specifier - The module name as written.
	 * @returns The path under the root; `undefined` for another package.
	 * @example
	 * this.targetPath('core/a.ts', '../vscode/b.js'); // 'vscode/b.js'
	 */
	private targetPath(from: string, specifier: string): string | undefined {
		if (/^\.\.?(\/|$)/.test(specifier)) {
			return posix.join(posix.dirname(from), specifier);
		}
		const own = `${this.packageName}/`;
		return this.packageName && specifier.startsWith(own) ? specifier.slice(own.length) : undefined;
	}

	/**
	 * Builds one entry of this rule.
	 *
	 * @param unit - The file at fault; only its `path` is read.
	 * @param line - Line of the import, starting at 1.
	 * @param subject - The specifier as written, or the path of an uncovered file.
	 * @returns The violation.
	 * @example
	 * this.violation(unit, 3, 'vscode');
	 */
	private violation({ path }: SourceUnit, line: number, subject: string): RuleViolation {
		return { rule: this.name, path, line, subject };
	}
}
