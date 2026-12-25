import * as assert from 'assert';
import { OneDoorRule, type Door } from '../../../src/testing/rules/one-door-rule.js';
import { SourceUnit } from '../../../src/testing/rules/source-unit.js';

const SPAWNER = 'core/engine/node-process-spawner.ts';

/** `line:subject` of each violation one door finds in one in-memory file. */
function found(door: Door, path: string, text: string): string[] {
	return new OneDoorRule([door]).check(new SourceUnit(path, text)).map(v => `${v.line}:${v.subject}`);
}

suite('OneDoorRule', () => {
	const spawnDoor: Door = { kind: 'module', match: 'child_process', owners: [SPAWNER] };

	test('a module is imported only by its owner', () => {
		const text = "const a = 1;\nimport { spawn } from 'child_process';";
		assert.deepStrictEqual(new OneDoorRule([spawnDoor]).check(new SourceUnit('core/a.ts', text)),
			[{ rule: 'one-door', path: 'core/a.ts', line: 2, subject: 'child_process' }]);
		assert.deepStrictEqual(found(spawnDoor, SPAWNER, text), []);
	});

	test('node:child_process is the same module', () => {
		const text = "const cp = require('node:child_process');";
		assert.deepStrictEqual(found(spawnDoor, 'core/a.ts', text), ['1:child_process']);
		assert.deepStrictEqual(found(spawnDoor, SPAWNER, text), []);
	});

	test('the door node:child_process also catches child_process', () => {
		const door: Door = { ...spawnDoor, match: 'node:child_process' };
		const text = "import 'child_process';";
		assert.deepStrictEqual(found(door, 'core/a.ts', text), ['1:child_process']);
		assert.deepStrictEqual(found(door, SPAWNER, text), []);
	});

	test('a module door with a RegExp catches a relative import', () => {
		const door: Door = { kind: 'module', match: /engine\/session\.js$/, owners: ['core/engine/'] };
		const text = "export * from '../engine/session.js';\nimport './other.js';";
		assert.deepStrictEqual(found(door, 'core/a.ts', text), ['1:../engine/session.js']);
		assert.deepStrictEqual(found(door, 'core/engine/b.ts', text), []);
	});

	test('a string door paired with the module door catches the calls that are no import', () => {
		const stringDoor: Door = { kind: 'string', match: /^(?:node:)?child_process$/, owners: [SPAWNER] };
		const rule = new OneDoorRule([spawnDoor, stringDoor]);
		const text = "process.getBuiltinModule('child_process');\nmodule.require('node:child_process');";
		const paired = (path: string): string[] => rule.check(new SourceUnit(path, text)).map(v => `${v.line}:${v.subject}`);
		assert.deepStrictEqual(found(spawnDoor, 'core/a.ts', text), []);
		assert.deepStrictEqual(paired('core/a.ts'), ['1:child_process', '2:node:child_process']);
		assert.deepStrictEqual(paired(SPAWNER), []);
	});

	test('a string lives only in its owner folder', () => {
		const door: Door = { kind: 'string', match: 'vault.open', owners: ['core/gateways/'] };
		const text = "call('vault.open');\ncall(`vault.open`);";
		assert.deepStrictEqual(found(door, 'core/b.ts', text), ['1:vault.open', '2:vault.open']);
		assert.deepStrictEqual(found(door, 'core/gateways-x/a.ts', text), ['1:vault.open', '2:vault.open']);
		assert.deepStrictEqual(found(door, 'core/gateways/a.ts', text), []);
		assert.deepStrictEqual(found(door, 'core/gateways/deep/b.ts', text), []);
	});

	test('only literals are read, and a string match means equal', () => {
		const door: Door = { kind: 'string', match: 'vault.open', owners: [] };
		const text = "// 'vault.open'\n/* `vault.open` */\ncall('vault.opened');\ncall(`vault.open${n}`);\ncall('vault.open');";
		assert.deepStrictEqual(found(door, 'core/a.ts', text), ['5:vault.open']);
	});

	test('a g pattern finds every matching string', () => {
		const door: Door = { kind: 'string', match: /vault\./g, owners: ['core/gateways/'] };
		const text = "call('vault.a');\ncall('vault.b');";
		assert.deepStrictEqual(found(door, 'core/a.ts', text), ['1:vault.a', '2:vault.b']);
		assert.deepStrictEqual(found(door, 'core/gateways/a.ts', text), []);
	});
});
