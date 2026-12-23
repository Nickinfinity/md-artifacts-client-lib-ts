import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { RuleReport } from '../../../src/testing/rules/rule-report.js';
import type { SourceRule } from '../../../src/testing/rules/source-rule.js';

const flagsEveryFile: SourceRule = {
	name: 'layer',
	check: unit => [{ rule: 'layer', path: unit.path, line: 1, subject: unit.text }],
};

suite('RuleReport', () => {
	let root: string;
	setup(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'mda-rule-report-')); });
	teardown(() => fs.rmSync(root, { recursive: true }));

	const put = (file: string, text: string): void => {
		const target = path.join(root, file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, text);
	};

	test('reports a planted violation in each .ts file, sorted, and skips .d.ts files', () => {
		put('core/b.ts', 'two');
		put('a.ts', 'one');
		put('core/types.d.ts', 'three');
		const { scanned, violations } = new RuleReport([flagsEveryFile]).run(root);
		assert.deepStrictEqual(scanned, ['a.ts', 'core/b.ts']);
		assert.deepStrictEqual(violations, [
			{ rule: 'layer', path: 'a.ts', line: 1, subject: 'one' },
			{ rule: 'layer', path: 'core/b.ts', line: 1, subject: 'two' },
		]);
	});

	test('scans every file kind that tsc compiles, and no declaration file', () => {
		for (const file of ['a.cts', 'b.mts', 'c.ts', 'd.tsx', 'e.d.cts', 'f.d.mts', 'g.d.ts', 'h.js']) {
			put(file, '');
		}
		assert.deepStrictEqual(new RuleReport([]).run(root).scanned, ['a.cts', 'b.mts', 'c.ts', 'd.tsx']);
	});

	test('a root without a TypeScript file throws, so an empty walk is never green', () => {
		put('readme.md', '');
		assert.throws(() => new RuleReport([flagsEveryFile]).run(root), /no TypeScript file/);
	});

	test('a matching allowlist entry hides its violation and no other', () => {
		put('a.ts', 'one');
		put('b.ts', 'one');
		const { violations } = new RuleReport([flagsEveryFile], [{ rule: 'layer', path: 'a.ts', subject: 'one' }]).run(root);
		assert.deepStrictEqual(violations.map(v => v.path), ['b.ts']);
	});

	test('an allowlist entry that matches nothing is a violation', () => {
		put('a.ts', 'one');
		const { violations } = new RuleReport([], [{ rule: 'layer', path: 'a.ts', subject: 'gone' }]).run(root);
		assert.deepStrictEqual(violations, [{ rule: 'stale-allowlist', path: 'a.ts', line: 1, subject: 'layer: gone' }]);
	});
});
