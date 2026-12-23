import * as assert from 'node:assert';
import * as path from 'node:path';
import {
	LayerRule, ModuleStateRule, OneDoorRule, PatternDocRule, RuleReport, type Door, type Layer,
} from '../../src/testing/index.js';

const LAYERS: readonly Layer[] = [
	{ path: 'core/', mayImport: ['node:', 'core/'] },
	{ path: 'vscode/', mayImport: ['node:', 'core/', 'vscode/', 'vscode'] },
	{ path: 'testing/', mayImport: ['node:', 'core/', 'testing/', 'typescript'] },
];

const SPAWNER = ['core/engine/node-process-spawner.ts'];
const DOORS: readonly Door[] = [
	{ kind: 'module', match: /^(?:child_process|cluster)$/, owners: SPAWNER },
	// The names as strings too: `process.getBuiltinModule('child_process')` is not an import.
	{ kind: 'string', match: /^(?:node:)?(?:child_process|cluster)$/, owners: SPAWNER },
];

suite('architecture', () => {
	test('src/ keeps every design rule, with nothing allowlisted', () => {
		const report = new RuleReport([
			new PatternDocRule(),
			new LayerRule(LAYERS, 'md-artifacts-client-lib-ts'),
			new ModuleStateRule(),
			new OneDoorRule(DOORS),
		]);
		const { scanned, violations } = report.run(path.resolve('src'));
		assert.ok(scanned.includes('testing/rules/rule-report.ts'));
		assert.deepStrictEqual(violations, []);
	});
});
