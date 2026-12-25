import type { SourceUnit } from './source-unit.js';

/**
 * One broken design rule. `line` starts at 1; `subject` is the class, variable, import or
 * string at fault.
 *
 * Pattern: DTO
 *
 * @example
 * const v: RuleViolation = { rule: 'layer', path: 'core/a.ts', line: 1, subject: 'vscode' };
 */
export interface RuleViolation {
	readonly rule: string;
	readonly path: string;
	readonly line: number;
	readonly subject: string;
}

/**
 * Lists the design-rule violations of one source file.
 *
 * Pattern: Specification
 *
 * @example
 * const noFiles: SourceRule = { name: 'none', check: () => [] };
 */
export interface SourceRule {
	readonly name: string;
	/**
	 * Checks one file.
	 *
	 * @param unit - The file to check.
	 * @returns One entry per violation; empty when the file keeps the rule.
	 * @example
	 * rule.check(new SourceUnit('core/a.ts', "import 'vscode';"));
	 */
	check(unit: SourceUnit): readonly RuleViolation[];
}
