import * as assert from 'node:assert';

import { LayerRule, type Layer } from '../../../src/testing/rules/layer-rule.js';
import { SourceUnit } from '../../../src/testing/rules/source-unit.js';

const LAYERS: readonly Layer[] = [
	{ path: 'core/', mayImport: ['node:', 'core/'] },
	{ path: 'vscode/', mayImport: ['node:', 'core/', 'vscode/', 'vscode'] },
	{ path: 'testing/', mayImport: ['node:', 'core/', 'testing/', 'typescript'] },
];
const NAME = 'md-artifacts-client-lib-ts';
const rule = new LayerRule(LAYERS, NAME);

/** The subjects a rule reports for one in-memory file. */
function subjects(path: string, text: string, by: LayerRule = rule): string[] {
	return by.check(new SourceUnit(path, text)).map(v => v.subject);
}

/** `text` is a violation in `core/` and allowed in `vscode/`. */
function vscodeOnly(text: string): void {
	assert.deepStrictEqual(subjects('core/a.ts', text), ['vscode']);
	assert.deepStrictEqual(subjects('vscode/a.ts', text), []);
}

suite('LayerRule', () => {
	test('import * as vscode in core/ is a violation', () => {
		assert.deepStrictEqual(rule.check(new SourceUnit('core/a.ts', "\nimport * as vscode from 'vscode';")),
			[{ rule: 'layer', path: 'core/a.ts', line: 2, subject: 'vscode' }]);
		vscodeOnly("import * as vscode from 'vscode';");
	});

	test('import type', () => vscodeOnly("import type { Uri } from 'vscode';"));
	test('export … from', () => vscodeOnly("export { Uri } from 'vscode';"));
	test('import()', () => vscodeOnly("const v = import('vscode');"));
	test("type import('vscode').Uri", () => vscodeOnly("let u: import('vscode').Uri;"));
	test('import x = require()', () => vscodeOnly("import v = require('vscode');"));
	test('require()', () => vscodeOnly("const v = require('vscode');"));

	test('core/ reaching ../vscode/x', () => {
		assert.deepStrictEqual(subjects('core/a.ts', "import '../vscode/x.js';"), ['../vscode/x.js']);
		assert.deepStrictEqual(subjects('core/b/a.ts', "import '../x.js'; import '..';"), []);
	});

	test('own package name counts as the layer it names', () => {
		const text = `import '${NAME}/vscode';`;
		assert.deepStrictEqual(subjects('core/a.ts', text), [`${NAME}/vscode`]);
		assert.deepStrictEqual(subjects('vscode/a.ts', text), []);
		assert.deepStrictEqual(subjects('vscode/a.ts', text, new LayerRule(LAYERS)), [`${NAME}/vscode`]);
	});

	test('a file in no layer is one violation at line 1', () => {
		assert.deepStrictEqual(rule.check(new SourceUnit('other/a.ts', "\nimport 'x';\nimport 'y';")),
			[{ rule: 'layer', path: 'other/a.ts', line: 1, subject: 'other/a.ts' }]);
		assert.deepStrictEqual(subjects('core/a.ts', ''), []);
	});

	test('a computed import(n)', () => {
		assert.deepStrictEqual(subjects('core/a.ts', "import(n); import('node:fs');"), ['(computed)']);
	});

	test('corex/a is not core/', () => {
		assert.deepStrictEqual(subjects('vscode/a.ts', "import '../corex/a.js'; import '../core/a.js';"), ['../corex/a.js']);
	});

	test('the longest path is the layer, in either order', () => {
		const rows: Layer[] = [{ path: 'a/', mayImport: ['x'] }, { path: 'a/b/', mayImport: ['y'] }];
		for (const order of [rows, [...rows].reverse()]) {
			const nested = new LayerRule(order);
			assert.deepStrictEqual(subjects('a/b/c.ts', "import 'x'; import 'y';", nested), ['x']);
			assert.deepStrictEqual(subjects('a/c.ts', "import 'x'; import 'y';", nested), ['y']);
		}
	});

	test('testing/ may import typescript and node:fs, not vscode', () => {
		assert.deepStrictEqual(
			subjects('testing/a.ts', "import 'typescript'; import 'typescript/x'; import 'node:fs'; import 'fs'; import 'vscode'; import 'typescriptx';"),
			['vscode', 'typescriptx']);
	});
});
