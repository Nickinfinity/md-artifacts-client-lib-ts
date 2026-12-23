import * as assert from 'node:assert';
import type { NoteDraft } from '../../../src/core/contracts/note.js';
import { NoteTranslator } from '../../../src/core/gateways/note-translator.js';
const draft: NoteDraft = { type: 'Invented', title: 'T', description: 'D', tags: ['t'], properties: { extension: 'x' }, blocks: [{ heading: 'H', description: 'B', language: 'l', code: 'c', variables: [{ name: 'VK-a', value: ['1'] }] }] };
suite('NoteTranslator', () => {
	test('the whole model', () => {
		assert.deepStrictEqual(JSON.parse(JSON.stringify(NoteTranslator.model(draft))), { extension: 'x', artifactType: 'Invented', title: 'T', description: 'D', tags: ['t'], blocks: [{ heading: 'H', description: 'B', language: 'l', code: 'c', vars: [{ name: 'VK-a', value: ['1'] }] }] });
	});
	test('a property never replaces a field', () => {
		const hostile = { artifactType: 'x', title: 'x', description: 'x', tags: 'x', blocks: 'x', layout: 'x', index: 'x', paths: 'x' };
		const { blocks: _, ...plain } = JSON.parse(JSON.stringify(NoteTranslator.model({ ...draft, properties: hostile }))) as Record<string, unknown>;
		assert.deepStrictEqual(plain, { artifactType: 'Invented', title: 'T', description: 'D', tags: ['t'] });
	});
	test('parts', () => {
		assert.deepStrictEqual([NoteTranslator.variable({ name: 'a', defaultValue: 'd' }), NoteTranslator.variable({ name: 'a', defaultValue: '', value: { b: '1' } })], [{ name: 'a', value: 'd' }, { name: 'a', value: { b: '1' } }]);
		const all = { extension: '1', provider: '2', model: '3', version: '4', env: '5', target: '6' };
		assert.deepStrictEqual(NoteTranslator.properties(all), all);
		assert.deepStrictEqual(NoteTranslator.properties({ env: '' }), {});
		assert.deepStrictEqual([NoteTranslator.error(undefined), NoteTranslator.error({ code: 'a' }), NoteTranslator.error({ code: 'a', params: { b: '1' } })], [{}, { error: { code: 'a', params: {} } }, { error: { code: 'a', params: { b: '1' } } }]);
	});
});
