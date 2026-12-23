import * as ts from 'typescript';

/**
 * One source file as the design rules see it: its path, text, syntax tree and imports. `path` is
 * POSIX and relative to the scanned root (`core/engine/x.ts`, no `src/`).
 *
 * Pattern: Value Object
 *
 * @example
 * new SourceUnit('core/a.ts', "import 'vscode';").imports; // [{ specifier: 'vscode', line: 1 }]
 */
export class SourceUnit {
	private parsed: ts.SourceFile | undefined;

	/**
	 * Holds one file; nothing is parsed yet.
	 *
	 * @param path - POSIX path, relative to the scanned root.
	 * @param text - The file's content.
	 * @example
	 * new SourceUnit('core/a.ts', 'export {};');
	 */
	constructor(readonly path: string, readonly text: string) {}

	/**
	 * The syntax tree, parsed once, with parent nodes set.
	 *
	 * @returns The same tree on every read.
	 * @example
	 * unit.ast.statements.length;
	 */
	get ast(): ts.SourceFile {
		this.parsed ??= ts.createSourceFile(this.path, this.text, ts.ScriptTarget.Latest, true);
		return this.parsed;
	}

	/**
	 * Every node of the tree, depth first.
	 *
	 * @returns The nodes, the file itself first.
	 * @example
	 * [...unit.nodes()].filter(ts.isClassLike);
	 */
	nodes(): Iterable<ts.Node> {
		return this.walk(this.ast);
	}

	/**
	 * Line of a node's first token, its doc comment excluded.
	 *
	 * @param node - A node of this file's tree.
	 * @returns The line, starting at 1.
	 * @example
	 * unit.lineOf(unit.ast.statements[0]);
	 */
	lineOf(node: ts.Node): number {
		return this.ast.getLineAndCharacterOfPosition(node.getStart(this.ast)).line + 1;
	}

	/**
	 * The doc comment nearest to a declaration. A class expression without its own takes the one of
	 * its variable statement. TypeScript attaches none that follows `{` on the same line.
	 *
	 * @param node - A declaration of this file's tree.
	 * @returns The comment, or `undefined`.
	 * @example
	 * unit.docOf(unit.ast.statements[0])?.comment;
	 */
	docOf(node: ts.Node): ts.JSDoc | undefined {
		return ts.getJSDocCommentsAndTags(node).find(ts.isJSDoc);
	}

	/**
	 * Removes parentheses, type assertions, `satisfies` and `!` around an expression.
	 *
	 * @param node - The expression as written.
	 * @returns The innermost expression.
	 * @example
	 * // ([] as string[])  → []
	 * unit.unwrap(node);
	 */
	unwrap(node: ts.Expression): ts.Expression {
		const wraps = ts.isParenthesizedExpression(node) || ts.isAssertionExpression(node)
			|| ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node);
		return wraps ? this.unwrap(node.expression) : node;
	}

	/**
	 * Every import, in each form TypeScript has. Read from the tree, because
	 * `ts.preProcessFile` loses imports that follow a regex literal with a quote in it.
	 *
	 * @returns The specifiers with their lines; a computed specifier is `undefined`.
	 * @example
	 * unit.imports.some(i => i.specifier === 'vscode');
	 */
	get imports(): readonly { readonly specifier: string | undefined; readonly line: number }[] {
		return [...this.nodes()].flatMap(node => {
			const at = this.specifierNode(node);
			return at ? [{ specifier: ts.isStringLiteralLike(at) ? at.text : undefined, line: this.lineOf(at) }] : [];
		});
	}

	/**
	 * Says whether this file is one of the scopes, or lies in one.
	 *
	 * @param scopes - File paths, or folders that end in `/`.
	 * @returns `true` when one scope covers the file.
	 * @example
	 * new SourceUnit('core/a.ts', '').within(['core/']); // true
	 */
	within(scopes: readonly string[]): boolean {
		return scopes.some(scope => scope.endsWith('/') ? this.path.startsWith(scope) : this.path === scope);
	}

	/**
	 * Yields a node, then everything below it.
	 *
	 * @param node - Where to start.
	 * @returns The nodes, depth first.
	 * @example
	 * [...this.walk(this.ast)].length;
	 */
	private *walk(node: ts.Node): Generator<ts.Node> {
		yield node;
		const children: ts.Node[] = [];
		ts.forEachChild(node, child => { children.push(child); });
		for (const child of children) {
			yield* this.walk(child);
		}
	}

	/**
	 * Finds the node that holds the module name when `node` imports something.
	 *
	 * @param node - Any node of the tree.
	 * @returns The specifier's node; `undefined` when `node` is no import.
	 * @example
	 * // import 'vscode';  → the literal 'vscode'
	 * this.specifierNode(node);
	 */
	private specifierNode(node: ts.Node): ts.Node | undefined {
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
			return node.moduleSpecifier;
		}
		if (ts.isExternalModuleReference(node)) {
			return node.expression;
		}
		if (ts.isImportTypeNode(node)) {
			return ts.isLiteralTypeNode(node.argument) ? node.argument.literal : node.argument;
		}
		return ts.isCallExpression(node) && this.isImportCall(node) ? node.arguments[0] : undefined;
	}

	/**
	 * Says whether a call is `import(…)` or `require(…)`.
	 *
	 * @param call - The call; only its `expression` is read.
	 * @returns `true` for either form.
	 * @example
	 * // require('fs')  → true
	 * this.isImportCall(node);
	 */
	private isImportCall({ expression }: ts.CallExpression): boolean {
		return expression.kind === ts.SyntaxKind.ImportKeyword
			|| (ts.isIdentifier(expression) && expression.text === 'require');
	}
}
