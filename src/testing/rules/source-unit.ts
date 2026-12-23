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
	 * @param path - POSIX path, relative to the scanned root.
	 * @param text - The file's content.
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

	private *walk(node: ts.Node): Generator<ts.Node> {
		yield node;
		const children: ts.Node[] = [];
		ts.forEachChild(node, child => { children.push(child); });
		for (const child of children) {
			yield* this.walk(child);
		}
	}

	/** The node that holds the module name when `node` imports something. */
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

	private isImportCall({ expression }: ts.CallExpression): boolean {
		return expression.kind === ts.SyntaxKind.ImportKeyword
			|| (ts.isIdentifier(expression) && expression.text === 'require');
	}
}
