import * as assert from 'node:assert';
import { LineSplitter } from '../../src/core/engine/line-splitter.js';

suite('LineSplitter', () => {
	test('a line over two chunks', () => {
		const splitter = new LineSplitter();
		assert.deepStrictEqual(splitter.push('ab'), []);
		assert.strictEqual(splitter.pending, 2);
		assert.deepStrictEqual(splitter.push('cd'), []);
		assert.strictEqual(splitter.pending, 4);
		assert.deepStrictEqual(splitter.push('e\nf'), ['abcde']);
		assert.strictEqual(splitter.pending, 1);
		assert.deepStrictEqual(splitter.push('\n'), ['f']);
		assert.strictEqual(splitter.pending, 0);
	});

	test('several lines in one chunk, empty lines left out', () => {
		const splitter = new LineSplitter();
		assert.deepStrictEqual(splitter.push('\na\n\nb\n\n'), ['a', 'b']);
		assert.strictEqual(splitter.pending, 0);
	});

	test('no cut at U+2028, U+2029 or \\r', () => {
		const splitter = new LineSplitter();
		assert.deepStrictEqual(splitter.push('a\u2028b\u2029c\r'), []);
		assert.strictEqual(splitter.pending, 6);
		assert.deepStrictEqual(splitter.push('\n'), ['a\u2028b\u2029c\r']);
		assert.strictEqual(splitter.pending, 0);
	});
});
