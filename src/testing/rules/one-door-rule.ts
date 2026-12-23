import * as ts from 'typescript';
import type { RuleViolation, SourceRule } from './source-rule.js';
import type { SourceUnit } from './source-unit.js';

/**
 * What only its owners may name: an imported module, or a string. An owner that ends in `/` is a
 * folder. A string `match` means equal; a `RegExp` may match anywhere. `node:x` and `x` are the
 * same module.
 *
 * Pattern: DTO
 *
 * @example
 * const spawn: Door = { kind: 'module', match: 'child_process', owners: ['core/engine/spawner.ts'] };
 */
export interface Door {
	readonly kind: 'module' | 'string';
	readonly match: string | RegExp;
	readonly owners: readonly string[];
}

/**
 * Flags the uses of a door outside its owners that it can read. A module door reads only the
 * import forms of `SourceUnit.imports`, not `process.getBuiltinModule`, `createRequire(f)()`,
 * `module.require` or an aliased `require`; a computed specifier is left to `LayerRule`. So a
 * security door is paired with a string door for the same name, which catches those forms. A
 * string door reads string literals and templates without substitutions; a template with a
 * substitution is not read.
 *
 * Pattern: Specification (concrete)
 *
 * @example
 * new OneDoorRule([{ kind: 'string', match: 'vault.open', owners: ['core/gateways/'] }]).check(unit);
 */
export class OneDoorRule implements SourceRule {
	readonly name = 'one-door';

	/**
	 * Takes the table of doors.
	 *
	 * @param doors - The doors to keep shut.
	 * @example
	 * new OneDoorRule([{ kind: 'module', match: 'child_process', owners: ['core/engine/spawner.ts'] }]);
	 */
	constructor(private readonly doors: readonly Door[]) {}

	/**
	 * Checks one file against every door it does not own.
	 *
	 * @param unit - The file to check.
	 * @returns One entry per use; `subject` is the module name without `node:`, or the string.
	 * @example
	 * rule.check(new SourceUnit('core/a.ts', "import 'node:child_process';"));
	 */
	check(unit: SourceUnit): readonly RuleViolation[] {
		return this.doors
			.filter(door => !unit.within(door.owners))
			.flatMap(door => this.uses(unit, door.kind)
				.filter(use => this.opens(door, use.name))
				.map(use => ({ rule: this.name, path: unit.path, line: use.line, subject: use.name })));
	}

	/**
	 * Lists what a file names, of one kind.
	 *
	 * @param unit - The file to read.
	 * @param kind - `module` reads imports, `string` reads string literals.
	 * @returns Each name with its line; computed specifiers are left out.
	 * @example
	 * this.uses(new SourceUnit('core/a.ts', "import 'node:fs';"), 'module'); // [{ name: 'fs', line: 1 }]
	 */
	private uses(unit: SourceUnit, kind: Door['kind']): { readonly name: string; readonly line: number }[] {
		if (kind === 'module') {
			return unit.imports.flatMap(({ specifier, line }) =>
				specifier === undefined ? [] : [{ name: this.bare(specifier), line }]);
		}
		return [...unit.nodes()]
			.filter(ts.isStringLiteralLike)
			.map(node => ({ name: node.text, line: unit.lineOf(node) }));
	}

	/**
	 * Says whether a name is the one a door guards.
	 *
	 * @param door - The door; its `kind` and `match` are read.
	 * @param name - A module name without `node:`, or a string.
	 * @returns `true` when the name matches.
	 * @example
	 * this.opens({ kind: 'module', match: 'node:fs', owners: [] }, 'fs'); // true
	 */
	private opens({ kind, match }: Door, name: string): boolean {
		if (typeof match !== 'string') {
			// `search`, not `test`: `test` keeps `lastIndex` between calls under the `g` flag.
			return name.search(match) >= 0;
		}
		return name === (kind === 'module' ? this.bare(match) : match);
	}

	/**
	 * Drops the `node:` prefix, so that both spellings of a built-in compare equal.
	 *
	 * @param module - A module name.
	 * @returns The name without the prefix.
	 * @example
	 * this.bare('node:fs'); // 'fs'
	 */
	private bare(module: string): string {
		return module.startsWith('node:') ? module.slice('node:'.length) : module;
	}
}
