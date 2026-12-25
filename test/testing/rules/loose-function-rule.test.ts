import * as assert from 'node:assert';
import { LooseFunctionRule } from '../../../src/testing/rules/loose-function-rule.js';
import { SourceUnit } from '../../../src/testing/rules/source-unit.js';

const found = (text: string): [string, number][] =>
	new LooseFunctionRule().check(new SourceUnit('core/a.ts', text)).map(v => [v.subject, v.line]);

suite('LooseFunctionRule', () => {
	/** Each row: what it shows, the forbidden text, its subject, and an allowed twin. */
	const twins: [string, string, string, string][] = [
		['exported function', 'export function f() {}', 'f', 'function f() {}'],
		['async function', 'export async function f() {}', 'f', 'async function f() {}'],
		['default function', 'export default function () {}', '(anonymous)', 'export default class {}'],
		['default arrow', 'export default () => 1;', '(anonymous)', 'const f = () => 1;'],
		['arrow constant', 'export const f = () => 1;', 'f', 'export class C { static m() {} a = () => 1; }'],
		['function expression', 'export const f = function () {};', 'f', 'const f = function () {};'],
		['as', 'export const f = (() => 1) as X;', 'f', 'export const f = 1 as X;'],
		['satisfies', 'export const f = (function () {}) satisfies X;', 'f', 'export const f = 1 satisfies X;'],
		['type assertion', 'export const f = <X>(() => 1);', 'f', 'export type F = () => void;'],
		['non-null', 'export const f = (() => 1)!;', 'f', 'export const f = x!;'],
		['object method', 'export const u = { f() {} };', 'u', 'const u = { f() {} };'],
		['nested function', 'export const u = { a: { b: () => 1 } };', 'u', 'export const T = { a: { b: 1 } };'],
		['accessor', 'export const u = { get a() { return 1; } };', 'u', 'export const T = { a: 1 };'],
		['setter', 'export const u = { set a(v: number) {} };', 'u', 'const u = { set a(v: number) {} };'],
		['spread of a literal', 'export const u = { ...{ f() {} } };', 'u', 'const T = { a: 1 };\nexport const u = { ...T };'],
		['array', 'export const a = [() => 1];', 'a', "export const a = [1, 'b'];"],
		['call result', 'export const n = () => f(() => 1);', 'n', 'export const n = f(() => 1);'],
		['alias of a local function', 'function f() {}\nexport const g = f;', 'g', "import { f } from './b.js';\nexport const g = f;"],
		['shorthand', 'const f = () => 1;\nexport const u = { f };', 'u', 'const f = 1;\nexport const u = { f };'],
		['default object', 'function f() {}\nexport default { f };', '(anonymous)', 'const f = 1;\nexport default { f };'],
		['export list', 'function f() {}\nexport { f };', 'f', "export { f } from './b.js';"],
		['renamed export', 'const f = () => 1;\nexport { f as g };', 'f', "function g() {}\nexport { f as g } from './b.js';"],
		['default name', 'function f() {}\nexport default f;', 'f', 'const f = 1;\nexport default f;'],
		['type-only export', 'function f() {}\nexport { f };', 'f', 'function f() {}\nexport type { f };'],
		['list beside a re-export', 'function f() {}\nexport { f };', 'f', "function f() {}\nexport { f } from './b.js';"],
		['type specifier', 'function f() {}\nexport { f };', 'f', 'function f() {}\nexport { type f };'],
		['parenthesized default', 'function f() {}\nexport default (f);', 'f', 'const f = 1;\nexport default (f);'],
		['name cycle', 'const b = () => 1;\nconst a = b;\nexport { a };', 'a', 'const a = b;\nconst b = a;\nexport { a };'],
	];
	for (const [what, bad, subject, good] of twins) {
		test(what, () => {
			assert.deepStrictEqual(found(bad).map(([s]) => s), [subject]);
			assert.deepStrictEqual(found(good), []);
		});
	}

	test('the violation is the whole DTO, on the line of the declaration', () => {
		const unit = new SourceUnit('core/a.ts', '\n/** Doc. */\nfunction f() {}\n\nexport { f as g };');
		assert.deepStrictEqual(new LooseFunctionRule().check(unit), [
			{ rule: 'loose-function', path: 'core/a.ts', line: 3, subject: 'f' },
		]);
	});

	test('overloads give one entry each, a name exported twice gives one', () => {
		assert.deepStrictEqual(found('export function f(a: 1): void;\nexport function f(a: number) {}'), [['f', 1], ['f', 2]]);
		assert.deepStrictEqual(found('export const f = () => 1;\nexport default f;'), [['f', 1]]);
	});
});
