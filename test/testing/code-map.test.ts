import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { SourceUnit } from '../../src/testing/index.js';

/** Every `path#Name` of the classes in `src/`, and of its classes with its interfaces. */
const declared = (accepts: (node: ts.Node) => node is ts.ClassDeclaration | ts.InterfaceDeclaration): string[] =>
	fs.readdirSync('src', { recursive: true, encoding: 'utf8' })
		.filter(file => file.endsWith('.ts'))
		.map(file => new SourceUnit(`src/${file.split(path.sep).join('/')}`, fs.readFileSync(path.join('src', file), 'utf8')))
		.flatMap(unit => [...unit.nodes()].filter(accepts).map(node => `${unit.path}#${node.name?.text ?? '(no name)'}`));

/** Every `path#Name` that the section "What exists" of `CODE_MAP.md` lists. */
const listed = (): string[] => {
	const exists = fs.readFileSync('CODE_MAP.md', 'utf8').split('\n## ').find(section => section.startsWith('What exists')) ?? '';
	return exists.split('\n### ').slice(1).flatMap(section => {
		const folder = /^`([^`]+)`/.exec(section)?.[1] ?? '';
		return [...section.matchAll(/^\| `(\w+)` \| `([^`]+)` \|/gm)].map(([, name, file]) => `${folder}${file}#${name}`);
	});
};

suite('code map', () => {
	test('CODE_MAP.md lists every class of src/', () => {
		const rows = new Set(listed());
		const classes = declared(ts.isClassDeclaration);
		assert.ok(classes.includes('src/core/vault/vault-path.ts#VaultPath'));
		assert.deepStrictEqual(classes.filter(name => !rows.has(name)), []);
	});

	test('CODE_MAP.md lists nothing that is gone or has moved', () => {
		const names = new Set(declared((node): node is ts.ClassDeclaration | ts.InterfaceDeclaration =>
			ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)));
		assert.deepStrictEqual(listed().filter(row => !names.has(row)), []);
	});
});
