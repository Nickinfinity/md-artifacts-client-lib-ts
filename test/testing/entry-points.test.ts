import * as assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as core from 'md-artifacts-client-lib-ts/core';
import * as html from 'md-artifacts-client-lib-ts/html';
import * as testing from 'md-artifacts-client-lib-ts/testing';
// A type leaves no trace at run time: a missing one stops the compiler here.
import type { ConflictPrompt as _P, ErrorReporter as _R, WriteOutcome as _W } from 'md-artifacts-client-lib-ts/core';
import { DeclarationGraph } from '../support/declaration-graph.js';

suite('entry points', () => {
	test('core and testing load by package name', () => {
		assert.ok(Object.hasOwn(core, 'VaultPath'));
		assert.ok(Object.hasOwn(testing, 'FakeEngineProcess'));
		assert.strictEqual(typeof testing.RuleReport, 'function');
	});

	test('core and testing export these values, and no other', () => {
		assert.deepStrictEqual(Object.keys(core).sort(), ['EngineRequestError', 'GuardedCreate', 'GuardedWrite', 'KindCatalog', 'LANGUAGE_TABLES', 'LanguageCatalog', 'MdaClientFactory', 'NoteRef', 'SessionVault', 'VaultPath']);
		assert.deepStrictEqual(Object.keys(testing).filter(name => /^(?:Fake|Engine)/.test(name)).sort(), ['EngineContractSuite', 'FakeEngineClient', 'FakeEngineProcess']);
	});

	// Page parts are built in Node tests and in scripts too, where `vscode` cannot be loaded.
	test('html loads on plain Node and gives the class of the vscode entry point', () => {
		assert.deepStrictEqual(Object.keys(html), ['Html']);
		assert.strictEqual(new html.Html().escape('<b>'), '&lt;b&gt;');
		assert.strictEqual(require.resolve('md-artifacts-client-lib-ts/html'), path.resolve('dist/src/vscode/html.js'));
	});

	const features = fs.readdirSync(path.resolve('src/core/features'));
	for (const name of features) {
		test(`feature ${name} loads by package name and shows no wire type`, () => {
			const loaded = require(`md-artifacts-client-lib-ts/features/${name}`) as Record<string, unknown>;
			assert.deepStrictEqual(Object.keys(loaded).length, 1);
			const reached = new DeclarationGraph(path.resolve('dist/src')).reachedFrom(`core/features/${name}/index.d.ts`);
			assert.deepStrictEqual(reached.filter(file => /^core\/(?:engine|gateways|shape)\//.test(file)), []);
		});
	}

	test('core loads no file of a feature', () => {
		const script = "require('md-artifacts-client-lib-ts/core'); console.log(JSON.stringify(Object.keys(require.cache)))";
		const files = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' })) as string[];
		assert.ok(files.some(file => file.endsWith(path.join('core', 'index.js'))));
		assert.deepStrictEqual(files.filter(file => file.includes(path.join('core', 'features'))), []);
	});

	// Resolved only: loading a table needs the host.
	test('each message table and each l10n file resolves by package name', () => {
		const tables = fs.readdirSync(path.resolve('src/vscode/messages')).map(file => `vscode/messages/${path.basename(file, '.ts')}`);
		const texts = fs.readdirSync(path.resolve('l10n')).map(file => `l10n/${file}`);
		assert.strictEqual(tables.length, texts.length);
		for (const name of [...tables, ...texts]) { assert.ok(fs.existsSync(require.resolve(`md-artifacts-client-lib-ts/${name}`)), name); }
	});

	// `testing/` is left out: it shows the wire on purpose.
	test('no wire type is reachable from core or vscode', () => {
		const graph = new DeclarationGraph(path.resolve('dist/src'));
		const fromCore = graph.reachedFrom('core/index.d.ts');
		assert.ok(fromCore.includes('core/contracts/request-error.d.ts'));
		const tables = fs.readdirSync(path.resolve('src/vscode/messages')).map(file => `vscode/messages/${path.basename(file, '.ts')}.d.ts`);
		const reached = [...fromCore, ...['vscode/index.d.ts', ...tables].flatMap(file => graph.reachedFrom(file))];
		assert.deepStrictEqual(reached.filter(file => /^core\/(?:engine|gateways|shape)\//.test(file)), []);
	});
});
