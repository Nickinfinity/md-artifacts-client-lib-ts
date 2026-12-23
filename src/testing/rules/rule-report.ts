import * as fs from 'node:fs';
import * as path from 'node:path';
import type { RuleViolation, SourceRule } from './source-rule.js';
import { SourceUnit } from './source-unit.js';

/** Every extension that `tsc` compiles: a kind left out here would escape all the rules. */
const SOURCE_FILE = /\.[cm]?tsx?$/;
const DECLARATION_FILE = /\.d\.[cm]?ts$/;

/**
 * Reports every rule violation of a source tree. An allowlist entry hides the violations with its
 * rule, path and subject. One that hides nothing is a violation itself, so the list only shrinks.
 *
 * Pattern: Facade
 *
 * @example
 * new RuleReport([new PatternDocRule()]).run(path.resolve('src')).violations;
 */
export class RuleReport {
	/**
	 * Takes the rules, and the violations that are known.
	 *
	 * @param rules - The rules to run on each file.
	 * @param allowlist - Known violations to hide.
	 * @example
	 * new RuleReport([new PatternDocRule()], [{ rule: 'pattern-doc', path: 'core/a.ts', subject: 'A' }]);
	 */
	constructor(
		private readonly rules: readonly SourceRule[],
		private readonly allowlist: readonly Omit<RuleViolation, 'line'>[] = [],
	) {}

	/**
	 * Runs every rule on every TypeScript file under a folder, declaration files excluded.
	 *
	 * @param root - The folder to scan.
	 * @returns The scanned paths, POSIX and sorted, with the violations found.
	 * @throws Error when the folder holds no TypeScript file: a wrong root must not look green.
	 * @example
	 * const { scanned, violations } = report.run(path.resolve('src'));
	 */
	run(root: string): { readonly scanned: readonly string[]; readonly violations: readonly RuleViolation[] } {
		const scanned = this.sourceFiles(root);
		const found = scanned.flatMap(file => {
			const unit = new SourceUnit(file, fs.readFileSync(path.join(root, file), 'utf8'));
			return this.rules.flatMap(rule => rule.check(unit));
		});
		const visible = found.filter(violation => !this.allowlist.some(entry => this.matches(entry, violation)));
		const stale = this.allowlist
			.filter(entry => !found.some(violation => this.matches(entry, violation)))
			.map(entry => ({ rule: 'stale-allowlist', path: entry.path, line: 1, subject: `${entry.rule}: ${entry.subject}` }));
		return { scanned, violations: [...visible, ...stale] };
	}

	/**
	 * Lists the files that `tsc` would compile under a folder.
	 *
	 * @param root - The folder to scan.
	 * @returns POSIX paths relative to `root`, sorted.
	 * @throws Error when there is none.
	 * @example
	 * this.sourceFiles('src'); // ['core/index.ts', …]
	 */
	private sourceFiles(root: string): string[] {
		const files = fs.readdirSync(root, { recursive: true, encoding: 'utf8' })
			.filter(file => SOURCE_FILE.test(file) && !DECLARATION_FILE.test(file))
			.map(file => file.split(path.sep).join('/'))
			.sort((a, b) => (a < b ? -1 : 1));
		if (files.length === 0) {
			throw new Error(`no TypeScript file under ${root}`);
		}
		return files;
	}

	/**
	 * Says whether an allowlist entry covers a violation. The line is ignored, because it drifts.
	 *
	 * @param entry - The allowlist entry.
	 * @param violation - A violation that was found.
	 * @returns `true` when rule, path and subject are equal.
	 * @example
	 * this.matches(entry, violation);
	 */
	private matches(entry: Omit<RuleViolation, 'line'>, violation: RuleViolation): boolean {
		return entry.rule === violation.rule && entry.path === violation.path && entry.subject === violation.subject;
	}
}
