import * as assert from 'node:assert';
import { RuleReport } from '../../../src/testing/rules/rule-report.js';
import type { SourceRule } from '../../../src/testing/rules/source-rule.js';
import { TempFolder } from '../../support/temp-folder.js';

const flagsEveryFile: SourceRule = {
	name: 'layer',
	check: unit => [{ rule: 'layer', path: unit.path, line: 1, subject: unit.text }],
};

suite('RuleReport', () => {
	let folder: TempFolder;
	setup(() => { folder = new TempFolder(); });
	teardown(() => folder.remove());

	test('reports a planted violation in each .ts file, sorted, and skips .d.ts files', () => {
		folder.write('core/b.ts', 'two');
		folder.write('a.ts', 'one');
		folder.write('core/types.d.ts', 'three');
		const { scanned, violations } = new RuleReport([flagsEveryFile]).run(folder.root);
		assert.deepStrictEqual(scanned, ['a.ts', 'core/b.ts']);
		assert.deepStrictEqual(violations, [
			{ rule: 'layer', path: 'a.ts', line: 1, subject: 'one' },
			{ rule: 'layer', path: 'core/b.ts', line: 1, subject: 'two' },
		]);
	});

	test('scans every file kind that tsc compiles, and no declaration file', () => {
		for (const file of ['a.cts', 'b.mts', 'c.ts', 'd.tsx', 'e.d.cts', 'f.d.mts', 'g.d.ts', 'h.js']) {
			folder.write(file, '');
		}
		assert.deepStrictEqual(new RuleReport([]).run(folder.root).scanned, ['a.cts', 'b.mts', 'c.ts', 'd.tsx']);
	});

	test('a root without a TypeScript file throws, so an empty walk is never green', () => {
		folder.write('readme.md', '');
		assert.throws(() => new RuleReport([flagsEveryFile]).run(folder.root), /no TypeScript file/);
	});

	test('a matching allowlist entry hides its violation and no other', () => {
		folder.write('a.ts', 'one');
		folder.write('b.ts', 'one');
		const { violations } = new RuleReport([flagsEveryFile], [{ rule: 'layer', path: 'a.ts', subject: 'one' }]).run(folder.root);
		assert.deepStrictEqual(violations.map(v => v.path), ['b.ts']);
	});

	test('an allowlist entry that matches nothing is a violation', () => {
		folder.write('a.ts', 'one');
		const { violations } = new RuleReport([], [{ rule: 'layer', path: 'a.ts', subject: 'gone' }]).run(folder.root);
		assert.deepStrictEqual(violations, [{ rule: 'stale-allowlist', path: 'a.ts', line: 1, subject: 'layer: gone' }]);
	});
});
