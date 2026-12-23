import * as ts from 'typescript';
import type { RuleViolation, SourceRule } from './source-rule.js';
import type { SourceUnit } from './source-unit.js';

const COLLECTIONS: ReadonlySet<string> = new Set(['Map', 'Set', 'WeakMap', 'WeakSet']);

type Binding = ts.VariableDeclaration | ts.PropertyDeclaration;

/**
 * Forbids module-level mutable state: a top-level `let` or `var` (blocks included), a `static`
 * field without `readonly`, and a top-level `const` or `static readonly` field that starts as
 * `new Map` / `Set` / `WeakMap` / `WeakSet`, `[]` or `{}` without a `Readonly…` / `readonly`
 * annotation. "Top-level" means not inside a function or a `static {}` block.
 *
 * Known limits, left to the reviewer: a non-empty object or array literal, an instance of any
 * other class, and state captured by a closure are not detected.
 *
 * Pattern: Specification (concrete)
 *
 * @example
 * new ModuleStateRule().check(new SourceUnit('core/a.ts', 'let x = 0;')); // one violation, `x`
 */
export class ModuleStateRule implements SourceRule {
	readonly name = 'module-state';

	/**
	 * Checks one file.
	 *
	 * @param unit - The file to check.
	 * @returns One entry per variable or field that holds module state.
	 * @example
	 * rule.check(new SourceUnit('core/a.ts', 'const m = new Map();'));
	 */
	check(unit: SourceUnit): readonly RuleViolation[] {
		return [...unit.nodes()]
			.filter((node): node is Binding => ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node))
			.filter(node => ts.isPropertyDeclaration(node) ? this.isStaticState(node) : this.isVariableState(node))
			.map(node => ({ rule: this.name, path: unit.path, line: unit.lineOf(node), subject: node.name.getText() }));
	}

	/**
	 * Says whether a variable is state of its module: `let`, `var`, or a `const` collection.
	 *
	 * @param node - Any variable declaration.
	 * @returns `true` for a mutable variable outside every function.
	 * @example
	 * // let count = 0;  → true
	 * this.isVariableState(node);
	 */
	private isVariableState(node: ts.VariableDeclaration): boolean {
		// A `catch` binding has no declaration list and lives only as long as its block.
		if (!ts.isVariableDeclarationList(node.parent) || !this.isTopLevel(node)) {
			return false;
		}
		const constant = (node.parent.flags & (ts.NodeFlags.Const | ts.NodeFlags.Using)) !== 0;
		return !constant || this.isMutableCollection(node);
	}

	/**
	 * Says whether a field is static state: not `readonly`, or a `readonly` collection.
	 *
	 * @param node - Any property declaration.
	 * @returns `true` for a mutable static field.
	 * @example
	 * // static cache = new Map();  → true
	 * this.isStaticState(node);
	 */
	private isStaticState(node: ts.PropertyDeclaration): boolean {
		const flags = ts.getCombinedModifierFlags(node);
		if (!(flags & ts.ModifierFlags.Static)) {
			return false;
		}
		return !(flags & ts.ModifierFlags.Readonly) || (this.isTopLevel(node) && this.isMutableCollection(node));
	}

	/**
	 * Says whether a node runs once per module, not once per call.
	 *
	 * @param node - Any node of a parsed file.
	 * @returns `true` when no function or static block surrounds the node.
	 * @example
	 * // function f() { let x; }  → false for `x`
	 * this.isTopLevel(node);
	 */
	private isTopLevel(node: ts.Node): boolean {
		return !ts.findAncestor(node, at => ts.isFunctionLike(at) || ts.isClassStaticBlockDeclaration(at));
	}

	/**
	 * Says whether a binding starts as an empty collection that its type lets others fill.
	 *
	 * @param binding - The declaration; its `type` and `initializer` are read.
	 * @returns `false` without an initializer, or when the type starts with `Readonly`.
	 * @example
	 * // const seen: ReadonlySet<string> = new Set();  → false
	 * this.isMutableCollection(node);
	 */
	private isMutableCollection({ type, initializer }: Binding): boolean {
		const annotation = type?.getText() ?? '';
		if (!initializer || annotation.startsWith('Readonly') || annotation.startsWith('readonly')) {
			return false;
		}
		return this.isEmptyCollection(this.unwrap(initializer));
	}

	/**
	 * Removes parentheses, type assertions and `satisfies` around an expression.
	 *
	 * @param node - The expression as written.
	 * @returns The innermost expression.
	 * @example
	 * // ([] as string[])  → []
	 * this.unwrap(node);
	 */
	private unwrap(node: ts.Expression): ts.Expression {
		const wraps = ts.isParenthesizedExpression(node) || ts.isAssertionExpression(node) || ts.isSatisfiesExpression(node);
		return wraps ? this.unwrap(node.expression) : node;
	}

	/**
	 * Says whether an expression creates a collection to be filled later.
	 *
	 * @param node - An unwrapped expression.
	 * @returns `true` for `[]`, `{}` and `new` of a known collection class.
	 * @example
	 * // new Map()  → true
	 * this.isEmptyCollection(node);
	 */
	private isEmptyCollection(node: ts.Expression): boolean {
		if (ts.isNewExpression(node)) {
			return ts.isIdentifier(node.expression) && COLLECTIONS.has(node.expression.text);
		}
		if (ts.isArrayLiteralExpression(node)) {
			return node.elements.length === 0;
		}
		return ts.isObjectLiteralExpression(node) && node.properties.length === 0;
	}
}
