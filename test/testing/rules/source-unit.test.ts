import * as assert from 'node:assert';
import * as ts from 'typescript';
import { SourceUnit } from '../../../src/testing/rules/source-unit.js';

const specifiers = (text: string): (string | undefined)[] => new SourceUnit('core/a.ts', text).imports.map(i => i.specifier);

suite('SourceUnit', () => {
	const forms = [
		"import 'm';",
		"import type { A } from 'm';",
		"export * from 'm';",
		"void import('m');",
		"let u: import('m').T;",
		"import x = require('m');",
		"const x = require('m');",
		"const s = `${require('m')}`;",
	];
	for (const form of forms) {
		test(`finds the import in: ${form}`, () => assert.deepStrictEqual(specifiers(form), ['m']));
	}

	test('an import in a comment or a string is none', () => {
		assert.deepStrictEqual(specifiers("// import 'a'\nconst s = \"import 'b'\";\nimport 'c';"), ['c']);
	});

	test('an import on the line after a regex with quotes is found, with its line', () => {
		const unit = new SourceUnit('core/a.ts', "const r = /[&<>\"'`]/;\nimport 'm';");
		assert.deepStrictEqual(unit.imports, [{ specifier: 'm', line: 2 }]);
	});

	test('a computed specifier is undefined', () => {
		assert.deepStrictEqual(specifiers('import(n); require(n);'), [undefined, undefined]);
	});

	test('the tree is parsed once', () => {
		const unit = new SourceUnit('core/a.ts', 'let x = 0;');
		assert.strictEqual(unit.ast, unit.ast);
	});

	test('the line of a documented class is the class line', () => {
		const unit = new SourceUnit('core/a.ts', '/**\n * Doc.\n */\nclass A {}');
		const found = [...unit.nodes()].filter(ts.isClassDeclaration);
		assert.deepStrictEqual(found.map(node => unit.lineOf(node)), [4]);
	});

	test('a folder scope needs the whole folder name, a file scope the whole path', () => {
		const within = (path: string, scope: string): boolean => new SourceUnit(path, '').within([scope]);
		assert.ok(within('core/a.ts', 'core/'));
		assert.ok(!within('corex/a.ts', 'core/'));
		assert.ok(within('app.ts', 'app.ts'));
		assert.ok(!within('app.tsx', 'app.ts'));
	});

	test('unwrap strips parentheses, assertions, satisfies and `!`, and nothing else', () => {
		const inner = (text: string): string => {
			const unit = new SourceUnit('core/a.ts', text);
			const [statement] = unit.ast.statements;
			assert.ok(ts.isExpressionStatement(statement));
			return unit.unwrap(statement.expression).getText();
		};
		assert.strictEqual(inner('((<X>(f as Y)!) satisfies Z);'), 'f');
		assert.strictEqual(inner('(f(g));'), 'f(g)');
	});
});

suite('SourceUnit.docOf', () => {
	/** Text of the doc comment of every node that `is` accepts. */
	const docs = (text: string, is: (node: ts.Node) => boolean): (string | undefined)[] => {
		const unit = new SourceUnit('core/a.ts', text);
		return [...unit.nodes()].filter(is).map(node => ts.getTextOfJSDocComment(unit.docOf(node)?.comment));
	};
	const cases: readonly [string, string, (node: ts.Node) => boolean, (string | undefined)[]][] = [
		['two in a row: the later', '/** 1 */\n/** 2 */\nfunction f() {}', ts.isFunctionDeclaration, ['2']],
		['value and statement: the value\'s', '/** s */\nconst x =\n/** v */\nclass {};', ts.isClassExpression, ['v']],
		['class expression without its own: the statement\'s', '/** s */\nconst x = class {};', ts.isClassExpression, ['s']],
		['second variable of a statement: none', '/** s */\nconst a = () => 1, b = () => 2;', ts.isVariableDeclaration, ['s', undefined]],
		['class expression in the second variable: the statement\'s', '/** s */\nconst a = 1, b = class {};', ts.isClassExpression, ['s']],
		['overloads: each its own', '/** 1 */\nfunction f(): void;\n/** 2 */\nfunction f(a: string): void;\nfunction f() {}', ts.isFunctionDeclaration, ['1', '2', undefined]],
		['accessors: each its own', 'class A {\n/** g */\nget x() { return 1; }\n/** s */\nset x(v) {}\n}', ts.isAccessor, ['g', 's']],
		['object literal member: its own', 'const o = {\n/** m */\nm() {} };', ts.isMethodDeclaration, ['m']],
		['class in parentheses: none', '/** s */\nconst x = (class {});', ts.isClassExpression, [undefined]],
		['class under `as`: none', '/** s */\nconst x = class {} as X;', ts.isClassExpression, [undefined]],
		['class in a call: none', '/** s */\nconst x = f(class {});', ts.isClassExpression, [undefined]],
		['after `{` on the same line: none', 'class A { /** d */ m() {} }', ts.isMethodDeclaration, [undefined]],
		['after `export`: none', 'export /** d */ class A {}', ts.isClassDeclaration, [undefined]],
		['after a decorator: none', '@d /** d */ class A {}', ts.isClassDeclaration, [undefined]],
	];
	for (const [name, text, is, expected] of cases) {
		test(name, () => assert.deepStrictEqual(docs(text, is), expected));
	}
});
