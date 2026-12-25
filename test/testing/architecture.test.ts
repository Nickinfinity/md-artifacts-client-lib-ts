import * as assert from 'node:assert';
import * as path from 'node:path';
import {
	DocCommentRule, LayerRule, LooseFunctionRule, ModuleStateRule, OneDoorRule, PatternDocRule, RuleReport, type Door, type Layer,
} from '../../src/testing/index.js';
import { EngineFixtures } from '../support/engine-fixtures.js';

/** The folders of `core/` that a consumer may see; the wire stays in the others. */
const CONTRACT = ['core/contracts/', 'core/vault/', 'core/language/', 'core/kinds/', 'core/write/', 'core/client/'];
/** One row each, so that no feature may import another. A new folder without a name here fails. */
const FEATURES = ['indexes', 'rendering', 'variables'];
const LAYERS: readonly Layer[] = [
	{ path: 'core/index.ts', mayImport: CONTRACT },
	{ path: 'core/shape/', mayImport: ['core/shape/'] },
	{ path: 'core/contracts/', mayImport: ['core/contracts/', 'core/vault/'] },
	{ path: 'core/vault/', mayImport: ['node:', 'core/vault/', 'core/contracts/', 'core/shape/'] },
	{ path: 'core/language/', mayImport: ['core/language/', 'core/contracts/'] },
	{ path: 'core/kinds/', mayImport: ['core/kinds/', 'core/contracts/', 'core/shape/'] },
	{ path: 'core/write/', mayImport: ['core/write/', 'core/contracts/', 'core/vault/'] },
	{ path: 'core/engine/', mayImport: ['node:', 'core/engine/', 'core/contracts/', 'core/shape/'] },
	{ path: 'core/gateways/', mayImport: ['core/gateways/', 'core/engine/', 'core/contracts/', 'core/vault/', 'core/shape/'] },
	{ path: 'core/client/', mayImport: ['core/client/', 'core/contracts/', 'core/kinds/', 'core/gateways/', 'core/engine/'] },
	...FEATURES.map(name => ({
		path: `core/features/${name}/`,
		mayImport: ['node:', `core/features/${name}/`, 'core/contracts/', 'core/vault/', 'core/shape/', 'core/engine/', 'core/gateways/'],
	})),
	{ path: 'vscode/', mayImport: ['node:', 'vscode', 'vscode/', 'core/shape/', ...CONTRACT] },
	{ path: 'testing/', mayImport: ['node:', 'typescript', 'testing/', 'core/'] },
];

const { types } = new EngineFixtures().initializeReply();
const TYPE_NAMES = new RegExp(`^(?:${types.flatMap(({ type, dir }) => [type, dir]).join('|')})$`);
/** Exact names: an error code such as `artifact.bad_path` looks the same. */
const METHODS = new RegExp(`^(?:${[...new Set(new EngineFixtures().opCases().map(c => c.method))].map(name => name.replaceAll('.', '\\.')).join('|')})$`);

const SPAWNER = ['core/engine/node-process-spawner.ts'];
const DOORS: readonly Door[] = [
	{ kind: 'module', match: /^(?:child_process|cluster|process_wrap|spawn_sync)$/, owners: SPAWNER },
	// The names as strings too: `process.getBuiltinModule('child_process')` is not an import, and
	// neither is `process.binding('spawn_sync')`.
	{ kind: 'string', match: /^(?:node:)?(?:child_process|cluster|process_wrap|spawn_sync)$/, owners: SPAWNER },
	{ kind: 'string', match: TYPE_NAMES, owners: [] },
	{ kind: 'string', match: METHODS, owners: ['core/engine/ops.ts', 'core/gateways/', 'core/features/'] },
	{ kind: 'string', match: 'file.conflict', owners: ['core/write/guarded-write.ts', 'vscode/messages/', 'testing/'] },
];

suite('architecture', () => {
	test('src/ keeps every design rule, with nothing allowlisted', () => {
		const report = new RuleReport([
			new PatternDocRule(),
			new DocCommentRule(),
			new LooseFunctionRule(),
			new LayerRule(LAYERS, 'md-artifacts-client-lib-ts'),
			new ModuleStateRule(),
			new OneDoorRule(DOORS),
		]);
		const { scanned, violations } = report.run(path.resolve('src'));
		assert.ok(scanned.includes('testing/rules/rule-report.ts'));
		assert.deepStrictEqual(violations, []);
	});
});
