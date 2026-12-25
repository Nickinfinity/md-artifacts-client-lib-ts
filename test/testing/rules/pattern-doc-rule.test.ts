import * as assert from 'node:assert';
import { PatternDocRule } from '../../../src/testing/rules/pattern-doc-rule.js';
import { SourceUnit } from '../../../src/testing/rules/source-unit.js';

const subjects = (text: string): string[] =>
	new PatternDocRule().check(new SourceUnit('core/a.ts', text)).map(v => v.subject);

/** Each pair: the forbidden text must name `A`, its allowed twin must name nothing. */
const twins = (forbidden: string, allowed: string): void => {
	assert.deepStrictEqual(subjects(forbidden), ['A']);
	assert.deepStrictEqual(subjects(allowed), []);
};

suite('PatternDocRule', () => {
	test('exported class without a Pattern line', () => {
		assert.deepStrictEqual(
			new PatternDocRule().check(new SourceUnit('core/a.ts', '/** Does things. */\nexport class A {}')),
			[{ rule: 'pattern-doc', path: 'core/a.ts', line: 2, subject: 'A' }],
		);
		assert.deepStrictEqual(subjects('/** Value Object */\nexport class A {}'), []);
	});

	test('interface', () => {
		twins('export interface A {}', '/** Pattern: Strategy */\nexport interface A {}');
	});

	test('class that is not exported', () => {
		twins('class A {}', '/** Pattern: Strategy */\nclass A {}');
	});

	test('class expression takes its own doc or its variable statement\'s', () => {
		assert.deepStrictEqual(subjects('const x = class {};'), ['(anonymous)']);
		assert.deepStrictEqual(subjects('/** Pattern: DTO */\nconst x = class {};'), []);
		// A doc of the class itself is read from the lines before it, and is nearer than the statement's.
		assert.deepStrictEqual(subjects('/** Words. */\nconst x =\n/** Pattern: DTO */\nclass {};'), []);
	});

	test('file-header comment above other code is not the class doc', () => {
		twins(
			"/** Pattern: Strategy */\nimport 'x';\nclass A {}",
			"/** Header. */\nimport 'x';\n/** Pattern: Strategy */\nclass A {}",
		);
	});

	test('only the last doc counts', () => {
		twins(
			'/** Pattern: DTO */\n/** Later. */\nclass A {}',
			'/** Earlier. */\n/** Pattern: DTO */\nclass A {}',
		);
	});

	test('empty Pattern', () => {
		twins('/** Pattern: */\nclass A {}', '/** Pattern: Proxy */\nclass A {}');
	});

	test('Value Object must start the line', () => {
		twins('/** Not a Value Object. */\nclass A {}', '/** Value Object. Holds a path. */\nclass A {}');
	});

	test('DTO with trailing words', () => {
		twins('/** DTO for the wire */\nclass A {}', '/** Pattern: DTO */\nclass A {}');
	});

	test('undocumented class inside a function', () => {
		twins(
			'function f() { class A {} }',
			'function f() {\n/** Pattern: Strategy */\nclass A {} }',
		);
	});

	test('Pattern after @example', () => {
		twins(
			'/**\n * @example\n * new A();\n */\nclass A {}',
			'/**\n * @example\n * new A();\n *\n * Pattern: Strategy\n */\nclass A {}',
		);
	});

	test('several patterns with roles', () => {
		twins(
			'/** Pattern: Proxy (), State */\nclass A {}',
			'/** Pattern: Proxy (real subject), State (context) */\nclass A {}',
		);
	});

	test('CRLF line ends', () => {
		twins(
			'/**\r\n * Words.\r\n */\r\nclass A {}',
			'/**\r\n * Words.\r\n *\r\n * Pattern: Chain of Responsibility\r\n */\r\nclass A {}',
		);
	});

	test('type aliases are exempt', () => {
		twins('type T = string;\nclass A {}', 'type T = string;');
	});
});
