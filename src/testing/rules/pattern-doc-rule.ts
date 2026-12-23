import * as ts from 'typescript';
import type { RuleViolation, SourceRule } from './source-rule.js';
import type { SourceUnit } from './source-unit.js';

/** `Name`, `Name Of Words` or either with a `(role)`. */
const NAME = String.raw`[A-Z][A-Za-z]*(?: [A-Za-z]+)*(?: \([^()]+\))?`;
/** A whole doc line: the pattern list, or plain data, optionally followed by a sentence. */
const PATTERN_LINE = new RegExp(
	String.raw`^(?:(?:Pattern: )?(?:Value Object|DTO)|Pattern: ${NAME}(?:, ${NAME})*)(?:\.(?:\s.*)?)?$`,
);
/** The comment markers around one line of a doc comment. */
const MARKERS = /^\s*(?:\/\*\*|\*(?!\/))?|\*\/\s*$/g;

/**
 * Every class, class expression and interface, exported or not, names its design pattern in a
 * line of its own doc comment (`Pattern: …`, `Value Object` or `DTO`). Type aliases are exempt.
 *
 * Pattern: Specification (concrete)
 *
 * @example
 * new PatternDocRule().check(new SourceUnit('core/a.ts', 'class A {}')); // one violation, `A`
 */
export class PatternDocRule implements SourceRule {
	readonly name = 'pattern-doc';

	/**
	 * Checks one file.
	 *
	 * @param unit - The file to check.
	 * @returns One entry per undocumented class or interface.
	 * @example
	 * rule.check(new SourceUnit('core/a.ts', '/** DTO *\/ interface A {}')); // []
	 */
	check(unit: SourceUnit): readonly RuleViolation[] {
		return [...unit.nodes()]
			.filter(node => ts.isClassLike(node) || ts.isInterfaceDeclaration(node))
			.filter(node => !this.namesPattern(node, unit.ast))
			.map(node => ({
				rule: this.name,
				path: unit.path,
				line: unit.lineOf(node),
				subject: node.name?.text ?? '(anonymous)',
			}));
	}

	/**
	 * Says whether a declaration's own doc comment has a pattern line.
	 *
	 * @param node - A class or an interface.
	 * @param file - The file that holds it.
	 * @returns `false` without a doc comment, or without such a line.
	 * @example
	 * // /** Pattern: Facade *\/ class A {}  → true
	 * this.namesPattern(node, unit.ast);
	 */
	private namesPattern(node: ts.Node, file: ts.SourceFile): boolean {
		// The raw text, because `comment` loses a line that follows a tag. The first doc is the
		// nearest one: a class expression without its own takes its variable statement's.
		const doc = ts.getJSDocCommentsAndTags(node).find(ts.isJSDoc);
		return doc?.getText(file).split('\n').some(line => PATTERN_LINE.test(line.replace(MARKERS, '').trim())) ?? false;
	}
}
