import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { DocCommentRule } from '../../../src/testing/rules/doc-comment-rule.js';
import { SourceUnit } from '../../../src/testing/rules/source-unit.js';

const subjects = (text: string): string[] =>
	new DocCommentRule().check(new SourceUnit('core/a.ts', text)).map(v => v.subject);

/** A doc comment on lines of its own: TypeScript attaches none that follows `{` on the same line. */
const doc = (...lines: string[]): string => `\n/**\n${lines.map(line => ` * ${line}`).join('\n')}\n */\n`;

const PLAIN = doc('Does.', '@example f();');
const VALUE = doc('Does.', '@returns It.', '@example f();');
const INHERIT = doc('@inheritdoc');

/** Name, forbidden source, its subjects, and the allowed twin. */
const cases: readonly [string, string, string[], string][] = [
	['a function needs a doc', 'function f(): void {}', ['f: doc'], `${PLAIN}function f(): void {}`],
	['a doc needs a description', `${doc('@example f();')}function f(): void {}`, ['f: description'], `${PLAIN}function f(): void {}`],
	['each parameter needs a tag', `${PLAIN}function f(a: 1, b: 2): void {}`, ['f: @param a', 'f: @param b'],
		`${doc('Does.', '@param a - A.', '@param b - B.', '@example f();')}function f(this: X, a: 1, b: 2): void {}`],
	['a tag of an old parameter does not count', `${doc('Does.', '@param old - A.', '@example f();')}function f(a: 1): void {}`, ['f: @param a'],
		`${doc('Does.', '@param a - A.', '@example f();')}function f(a: 1): void {}`],
	['a destructured parameter takes one tag', `${doc('Does.', '@param a - A.', '@example f();')}function f(a: 1, { b }: B): void {}`, ['f: @param 2'],
		`${doc('Does.', '@param a - A.', '@param options - O.', '@example f();')}function f({ b }: B, a: 1): void {}`],
	['two destructured parameters need a tag each', `${doc('Does.', '@param a - A.', '@example f();')}function f({ a }: A, { b }: B): void {}`, ['f: @param 2'],
		`${doc('Does.', '@param a - A.', '@param b - B.', '@example f();')}function f({ a }: A, { b }: B): void {}`],
	['only a Promise is looked into', `${PLAIN}function f(): Foo<void> {}`, ['f: @returns'], `${PLAIN}function f(): Promise<void> {}`],
	['a returned value needs a tag', `${PLAIN}function f(): number {}`, ['f: @returns'], `${VALUE}function f(): number {}`],
	['a function without a return type needs the tag', `${PLAIN}function f() {}`, ['f: @returns'],
		['void', 'never', 'undefined', 'Promise<void>', 'Promise<never>', 'Promise<undefined>', 'asserts this', 'asserts this is A']
			.map(type => `${PLAIN}function f(): ${type} {}`).join('')],
	['a constructor and a setter return nothing', `class A {${PLAIN}get x() {}}`, ['A: doc', 'x: @returns'],
		`${PLAIN}class A {${PLAIN}constructor() {}${doc('Does.', '@param v - V.', '@example f();')}set x(v: 1) {}}`],
	['an example is needed', `${doc('Does.')}function f(): void {}`, ['f: @example'], `${PLAIN}function f(): void {}`],
	['a tag without text does not count', `${doc('Does.', '@returns', '@example')}function f(): number {}`, ['f: @returns', 'f: @example'],
		`${VALUE}function f(): number {}`],
	['members of a class need a doc', `${PLAIN}class A {\nprivate m(): void {}\nconstructor() {}\nget x() {}\ny = () => 1;\n#z(): void {}\n}`,
		['m: doc', 'constructor: doc', 'x: doc', 'y: doc', '#z: doc'], `${PLAIN}class A { n = 1; }`],
	['a class expression needs a doc', 'const C = class {};\nf(class Named {});', ['(anonymous): doc', 'Named: doc'], `${PLAIN}const C = class {};`],
	['an interface and its methods need a doc', 'interface I {\nm(): void;\nget x(): number;\n}', ['I: doc', 'm: doc', 'x: doc'],
		`${PLAIN}interface I {\n${PLAIN}m(): void;\n}\ntype T = { m(): void };\nconst o = { m() {}, a: () => 1, get x() { return 1; } };\nf(() => 1, function () {});`],
	['a variable that holds a function needs a doc, wrapped or not', 'const f = (() => 1) as X;\nconst g = function () {};', ['f: doc', 'g: doc'],
		`${VALUE}const f = (() => 1) as X;\nconst n = 1;`],
	['nested functions and overloads each need a doc', `${PLAIN}function f(): void;\nfunction f(): void {\nfunction g(): void {}\n}`, ['f: doc', 'g: doc'],
		`${PLAIN}function f(): void;${PLAIN}function f(): void {}`],
	['@inheritdoc needs implements or extends', `${PLAIN}class A {${INHERIT}m(): void {}}`, ['m: description', 'm: @example'],
		`${PLAIN}class A implements I {${INHERIT}m(): void {}}\n${PLAIN}class B extends A {${INHERIT}m(): void {}${INHERIT}y = () => 1;${INHERIT}get x() {}}`],
	['@inheritdoc is refused on private and static members and constructors',
		`${PLAIN}class A extends B {${INHERIT}private m(): void {}${INHERIT}static s(): void {}${INHERIT}#p(): void {}${INHERIT}constructor() {}}`,
		['m', 's', '#p', 'constructor'].flatMap(name => [`${name}: description`, `${name}: @example`]),
		`${PLAIN}class A extends B {${INHERIT}protected m(): void {}}`],
	['@inheritdoc is refused outside class members', `${INHERIT}function f(): void {}\n${PLAIN}interface I extends J {${INHERIT}m(): void;}`,
		['f: description', 'f: @example', 'm: description', 'm: @example'], `${PLAIN}class A implements I {${INHERIT}m(): void {}}`],
	['a pattern line is no description',
		['Pattern: Facade. It does.', 'Value Object', 'DTO, a row.'].map(line => `${doc(line, '@example f();')}class A {}`).join(''),
		['A: description', 'A: description', 'A: description'], `${doc('Does.', '', 'Pattern: Facade', '', '@example f();')}class A {}`],
];

suite('DocCommentRule', () => {
	for (const [name, forbidden, expected, allowed] of cases) {
		test(name, () => {
			assert.deepStrictEqual(subjects(allowed), []);
			assert.deepStrictEqual(subjects(forbidden), expected);
		});
	}

	test('a violation names the rule, the file and the line of the declaration', () => {
		assert.deepStrictEqual(new DocCommentRule().check(new SourceUnit('core/a.ts', '\nfunction f(): void {}')),
			[{ rule: 'doc-comment', path: 'core/a.ts', line: 2, subject: 'f: doc' }]);
	});

	test('its own source keeps the rule', () => {
		const path = 'src/testing/rules/doc-comment-rule.ts';
		assert.deepStrictEqual(subjects(readFileSync(path, 'utf8')), []);
	});
});
