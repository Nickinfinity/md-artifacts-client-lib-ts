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
});
