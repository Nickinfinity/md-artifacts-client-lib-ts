import * as assert from 'node:assert';
import { PROPERTY_FIELDS, WireShape } from '../../../src/core/gateways/wire-shape.js';
const deep = (levels: number): unknown => { let v: unknown = '1'; for (let i = 0; i < levels; i++) { v = { a: v }; } return v; };
/** Each round adds two levels: the list and its record. */
const listed = (rounds: number): unknown => { let v: unknown = '1'; for (let i = 0; i < rounds; i++) { v = [{ a: v }]; } return v; };
suite('WireShape', () => {
	test('values', () => {
		const good: unknown[] = ['', 'a', [], ['a'], [{ a: '1' }], { a: ['1'] }, { a: { b: '1' } }, deep(100), listed(50)];
		const bad: unknown[] = [undefined, null, 5, true, [5], ['a', { a: '1' }], [['a']], { a: 5 }, [{ a: 5 }], deep(101), listed(51), deep(100_000)];
		assert.deepStrictEqual([good.map(v => WireShape.isValue(v)), bad.map(v => WireShape.isValue(v))], [good.map(() => true), bad.map(() => false)]);
	});
	test('records of a wrong field', () => {
		assert.deepStrictEqual([WireShape.isWritten({ path: 'a', hash: 'b' }), WireShape.isWritten({ path: 'a' }), WireShape.isWritten({ hash: 'b' })], [true, false, false]);
		assert.deepStrictEqual([WireShape.isVariable({ name: 'a', defaultValue: '' }), WireShape.isVariable({ name: 'a' }), WireShape.isVariable({ defaultValue: '' }), WireShape.isVariable({ name: 'a', defaultValue: '', value: 5 })], [true, false, false, false]);
		assert.deepStrictEqual([WireShape.isEntryError({ code: 'a' }), WireShape.isEntryError({}), WireShape.isEntryError({ code: 'a', params: { a: 5 } })], [true, false, false]);
	});
	test('the head of a note: a type, and every other field absent or of its type', () => {
		assert.strictEqual(WireShape.isNoteHead({ artifactType: 'Invented' }), true);
		assert.strictEqual(WireShape.isNoteHead({ title: 'T' }), false);
		for (const field of ['title', 'description', ...PROPERTY_FIELDS]) {
			assert.strictEqual(WireShape.isNoteHead({ artifactType: 'Invented', [field]: 5 }), false, field);
		}
		assert.strictEqual(WireShape.isNoteHead({ artifactType: 'Invented', tags: 'a' }), false);
	});
});
