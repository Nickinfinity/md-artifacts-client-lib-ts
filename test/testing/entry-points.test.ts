import * as assert from 'node:assert';
import * as path from 'node:path';
import * as core from 'md-artifacts-client-lib-ts/core';
import * as testing from 'md-artifacts-client-lib-ts/testing';
import { DeclarationGraph } from '../support/declaration-graph.js';

suite('entry points', () => {
	test('core and testing load by package name', () => {
		assert.ok(Object.hasOwn(core, 'VaultPath'));
		assert.ok(Object.hasOwn(testing, 'FakeEngineProcess'));
		assert.strictEqual(typeof testing.RuleReport, 'function');
	});

	// `testing/` is left out: it shows the wire on purpose.
	test('no wire type is reachable from core or vscode', () => {
		const graph = new DeclarationGraph(path.resolve('dist/src'));
		const fromCore = graph.reachedFrom('core/index.d.ts');
		assert.ok(fromCore.includes('core/contracts/request-error.d.ts'));
		const reached = [...fromCore, ...graph.reachedFrom('vscode/index.d.ts')];
		assert.deepStrictEqual(reached.filter(file => /^core\/(?:engine|gateways|shape)\//.test(file)), []);
	});
});
