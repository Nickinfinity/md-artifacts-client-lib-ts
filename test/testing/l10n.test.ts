import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { SourceUnit } from '../../src/testing/index.js';

const units = fs.readdirSync('src/vscode', { recursive: true, encoding: 'utf8' })
	.filter(file => file.endsWith('.ts'))
	.map(file => new SourceUnit(file.split(path.sep).join('/'), fs.readFileSync(path.join('src/vscode', file), 'utf8')));
/** Every use of `l10n`, as its call when it is `vscode.l10n.t('literal', …)`. */
const uses = units.flatMap(unit => [...unit.nodes()]
	.filter(node => (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && node.text === 'l10n')
	.map(node => {
		const call = node.parent.parent.parent;
		const key = ts.isCallExpression(call) && call.expression.getText() === 'vscode.l10n.t' ? call.arguments[0] : undefined;
		return { unit, at: `${unit.path}:${unit.lineOf(node)}`, key: key && ts.isStringLiteralLike(key) ? key.text : undefined };
	}));
/** The file whose table a source fills: a feature table its own, everything else the shared one. */
const bundleOf = (file: string): string => /^messages\/(\w+)\.ts$/.exec(file)?.[1] ?? 'client';
const places = (text: string): string[] => (text.match(/\{\d+\}/g) ?? []).sort();

suite('l10n', () => {
	test('every text is vscode.l10n.t with a literal', () => {
		assert.ok(uses.length > 0);
		assert.deepStrictEqual(uses.filter(use => use.key === undefined).map(use => use.at), []);
	});
	const names = [...new Set(uses.map(use => bundleOf(use.unit.path)))].sort();
	test('one file for each table, and no other', () => {
		assert.deepStrictEqual(fs.readdirSync('l10n').sort(), names.map(name => `${name}.es.json`));
	});
	for (const name of names) {
		test(`${name}.es.json holds the texts of its sources, with the same places`, () => {
			const spanish = JSON.parse(fs.readFileSync(`l10n/${name}.es.json`, 'utf8')) as Record<string, string>;
			const keys = new Set(uses.filter(use => bundleOf(use.unit.path) === name).map(use => use.key));
			assert.deepStrictEqual(Object.keys(spanish).sort(), [...keys].sort());
			assert.deepStrictEqual(Object.entries(spanish).filter(([key, text]) => text === '' || places(key).join() !== places(text).join()), []);
		});
	}
});
