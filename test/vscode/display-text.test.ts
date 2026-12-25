import * as assert from 'node:assert';
import { DisplayText } from '../../src/vscode/display-text.js';

suite('DisplayText', () => {
	test('keeps what a reader sees', () => {
		for (const text of ['', 'Notes/a b.md', 'día — 日本 \u{1F600}', '[x](y)']) { assert.strictEqual(new DisplayText(text).shown, text); }
	});
	test('hostile: control and direction characters', () => {
		const codes = [0x00, 0x0A, 0x1B, 0x7F, 0x85, 0x061C, 0x200E, 0x200F, 0x2028, 0x2029, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066, 0x2067, 0x2068, 0x2069];
		for (const code of codes) { assert.strictEqual(new DisplayText(`a${String.fromCodePoint(code)}b`).shown, 'a\uFFFDb', code.toString(16)); }
	});
	test('hostile: a long text is cut, and no half character is left', () => {
		assert.strictEqual(new DisplayText('x'.repeat(300)).shown, 'x'.repeat(300));
		assert.strictEqual(new DisplayText('x'.repeat(10_000)).shown, `${'x'.repeat(300)}…`);
		assert.strictEqual(new DisplayText(`${'x'.repeat(299)}\u{1F600}`).shown, `${'x'.repeat(299)}\uFFFD…`);
	});
});
