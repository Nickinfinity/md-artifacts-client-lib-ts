import * as assert from 'node:assert';
import { NoteRef } from '../../src/core/vault/note-ref.js';
suite('NoteRef', () => {
	test('next keeps the path and the old reference', () => {
		const ref = new NoteRef('N/a.md', '1');
		assert.deepStrictEqual([ref.next('2'), ref], [new NoteRef('N/a.md', '2'), new NoteRef('N/a.md', '1')]);
	});
});
