import * as ts from 'typescript';
import type { RuleViolation, SourceRule } from './source-rule.js';
import type { SourceUnit } from './source-unit.js';

/** What a top-level name, or an `export default`, can stand for. */
type Declared = ts.FunctionDeclaration | ts.VariableDeclaration | ts.ExportAssignment;
/** The top-level declarations of one file by name; overloads share a name. */
type Locals = ReadonlyMap<string, readonly Declared[]>;

/**
 * No exported function without a class that owns it: a function declaration, or a value that
 * holds a function (object, array, or the name of a local one). Only top-level statements count.
 *
 * Ceiling: a function made by a call, in a conditional, in a class expression, in a `namespace`,
 * bound by destructuring, read through a member access (`u.f`), supplied as a default
 * (`x ?? (() => 1)`), or reached through two names is not seen.
 *
 * Pattern: Specification (concrete)
 *
 * @example
 * new LooseFunctionRule().check(new SourceUnit('core/a.ts', 'export const f = () => 1;')); // `f`
 */
export class LooseFunctionRule implements SourceRule {
	readonly name = 'loose-function';

	/**
	 * Checks one file.
	 *
	 * @param unit - The file to check.
	 * @returns One entry per exported declaration that holds a function; `subject` is its local
	 * name, or `(anonymous)`.
	 * @example
	 * rule.check(new SourceUnit('core/a.ts', 'function f() {}\nexport { f as g };')); // `f`, line 1
	 */
	check(unit: SourceUnit): readonly RuleViolation[] {
		const locals = this.locals(unit);
		const exported = new Set(unit.ast.statements.flatMap(statement => this.exported(unit, statement, locals)));
		return [...exported]
			.filter(node => this.isLoose(unit, node, locals, 1))
			.map(node => ({
				rule: this.name,
				path: unit.path,
				line: unit.lineOf(node),
				subject: (ts.isExportAssignment(node) ? undefined : node.name?.getText(unit.ast)) ?? '(anonymous)',
			}));
	}

	/**
	 * Collects the top-level functions and variables by name.
	 *
	 * @param unit - The file that declares them.
	 * @returns The declarations of each name, in source order.
	 * @example
	 * this.locals(unit).get('f');
	 */
	private locals(unit: SourceUnit): Locals {
		const locals = new Map<string, Declared[]>();
		for (const statement of unit.ast.statements) {
			for (const node of this.declarations(statement)) {
				const name = node.name && ts.isIdentifier(node.name) ? node.name.text : undefined;
				if (name !== undefined) {
					locals.set(name, [...locals.get(name) ?? [], node]);
				}
			}
		}
		return locals;
	}

	/**
	 * Lists what a statement declares.
	 *
	 * @param statement - A top-level statement.
	 * @returns The function, or the variables; empty for any other statement.
	 * @example
	 * // const a = 1, b = 2;  → two declarations
	 * this.declarations(statement);
	 */
	private declarations(statement: ts.Statement): readonly (ts.FunctionDeclaration | ts.VariableDeclaration)[] {
		if (ts.isFunctionDeclaration(statement)) {
			return [statement];
		}
		return ts.isVariableStatement(statement) ? statement.declarationList.declarations : [];
	}

	/**
	 * Lists the declarations a statement exports. A re-export of another file exports none here.
	 *
	 * @param unit - The file that holds the statement.
	 * @param statement - A top-level statement.
	 * @param locals - The file's declarations by name.
	 * @returns The declarations; an `export default` of a new value is its own.
	 * @example
	 * // export { f as g };  → the declarations of `f`
	 * this.exported(unit, statement, locals);
	 */
	private exported(unit: SourceUnit, statement: ts.Statement, locals: Locals): readonly Declared[] {
		if (ts.isExportAssignment(statement)) {
			const value = unit.unwrap(statement.expression);
			return (ts.isIdentifier(value) ? locals.get(value.text) : undefined) ?? [statement];
		}
		if (ts.isExportDeclaration(statement)) {
			const list = statement.exportClause;
			if (statement.moduleSpecifier || statement.isTypeOnly || !list || !ts.isNamedExports(list)) {
				return [];
			}
			return list.elements
				.filter(element => !element.isTypeOnly)
				.flatMap(element => locals.get((element.propertyName ?? element.name).text) ?? []);
		}
		const exports = ts.canHaveModifiers(statement)
			&& ts.getModifiers(statement)?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
		return exports ? this.declarations(statement) : [];
	}

	/**
	 * Says whether a declaration is a function or holds one.
	 *
	 * @param unit - The file that holds it.
	 * @param node - The declaration.
	 * @param locals - The file's declarations by name.
	 * @param names - How many names may still be followed.
	 * @returns `true` for a function, or a value with one inside.
	 * @example
	 * // const u = { f() {} };  → true
	 * this.isLoose(unit, node, locals, 1);
	 */
	private isLoose(unit: SourceUnit, node: Declared, locals: Locals, names: number): boolean {
		if (ts.isFunctionDeclaration(node)) {
			return true;
		}
		const value = ts.isExportAssignment(node) ? node.expression : node.initializer;
		return value !== undefined && this.holds(unit, value, locals, names);
	}

	/**
	 * Says whether an expression is a function or holds one. A call is not looked into.
	 *
	 * @param unit - The file that holds it.
	 * @param written - The expression as written.
	 * @param locals - The file's declarations by name.
	 * @param names - How many names may still be followed.
	 * @returns `true` for a function, or a literal or name that leads to one.
	 * @example
	 * // [() => 1]  → true; f(() => 1)  → false
	 * this.holds(unit, value, locals, 1);
	 */
	private holds(unit: SourceUnit, written: ts.Expression, locals: Locals, names: number): boolean {
		const value = unit.unwrap(written);
		if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
			return true;
		}
		if (ts.isIdentifier(value)) {
			return names > 0 && (locals.get(value.text)?.some(node => this.isLoose(unit, node, locals, names - 1)) ?? false);
		}
		if (ts.isArrayLiteralExpression(value)) {
			return value.elements.some(element =>
				this.holds(unit, ts.isSpreadElement(element) ? element.expression : element, locals, names));
		}
		return ts.isObjectLiteralExpression(value)
			&& value.properties.some(member => this.memberHolds(unit, member, locals, names));
	}

	/**
	 * Says whether one member of an object literal is a function or holds one.
	 *
	 * @param unit - The file that holds it.
	 * @param member - The member.
	 * @param locals - The file's declarations by name.
	 * @param names - How many names may still be followed.
	 * @returns `true` for a method or accessor, or a value that holds a function.
	 * @example
	 * // { ...{ f() {} } }  → true
	 * this.memberHolds(unit, member, locals, 1);
	 */
	private memberHolds(unit: SourceUnit, member: ts.ObjectLiteralElementLike, locals: Locals, names: number): boolean {
		if (ts.isPropertyAssignment(member)) {
			return this.holds(unit, member.initializer, locals, names);
		}
		if (ts.isShorthandPropertyAssignment(member)) {
			return this.holds(unit, member.name, locals, names);
		}
		return ts.isSpreadAssignment(member) ? this.holds(unit, member.expression, locals, names) : true;
	}
}
