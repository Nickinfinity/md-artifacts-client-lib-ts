import * as assert from 'assert';
import { ModuleStateRule } from '../../../src/testing/rules/module-state-rule.js';
import { SourceUnit } from '../../../src/testing/rules/source-unit.js';

const subjects = (text: string): string[] =>
	new ModuleStateRule().check(new SourceUnit('core/a.ts', text)).map(v => v.subject);

suite('ModuleStateRule', () => {
	test('top-level let is a violation, with rule, path and line', () => {
		assert.deepStrictEqual(new ModuleStateRule().check(new SourceUnit('core/a.ts', '\nlet x = 0;')), [
			{ rule: 'module-state', path: 'core/a.ts', line: 2, subject: 'x' },
		]);
	});

	test('let inside a function is allowed, at top level it is not', () => {
		assert.deepStrictEqual(subjects('function f() { let inner = 0; }\nconst g = () => { var arrow = 0; };\nlet x = 0;'), ['x']);
	});

	test('a Readonly annotation is allowed, without it the collection is not', () => {
		assert.deepStrictEqual(subjects([
			'const s: ReadonlySet<string> = new Set();',
			'const l: readonly string[] = [];',
			'const o: Readonly<Record<string, string>> = {};',
			'const t: Set<string> = new Set();',
		].join('\n')), ['t']);
	});

	const forbidden: readonly (readonly [string, string])[] = [
		['var x = 0;', 'x'],
		['{ let x = 0; }', 'x'],
		['const m = new Map();', 'm'],
		['const w = new WeakMap();', 'w'],
		['const ws = new WeakSet();', 'ws'],
		['const m = new Map() as Map<string, string>;', 'm'],
		['const l: string[] = [];', 'l'],
		['const o = {};', 'o'],
		['class C { static cache = new Map(); }', 'cache'],
		['class C { static n = 0; }', 'n'],
		['class C { static readonly c = new Map(); }', 'c'],
		['const a = [] as const;', 'a'],
		['const a = ({}) satisfies object;', 'a'],
	];
	for (const [text, subject] of forbidden) {
		test(`violation: ${text}`, () => {
			assert.deepStrictEqual(subjects(text), [subject]);
		});
	}

	test('static readonly primitive is allowed, without readonly it is not', () => {
		assert.deepStrictEqual(subjects('class C { static readonly n = 0; static m = 0; }'), ['m']);
	});

	test('let inside a static block is allowed, at top level it is not', () => {
		assert.deepStrictEqual(subjects('class C { static { let inner = 0; } }\nlet x = 0;'), ['x']);
	});
});
