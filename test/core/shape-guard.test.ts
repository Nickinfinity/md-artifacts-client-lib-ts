import * as assert from 'node:assert';
import { ShapeGuard } from '../../src/core/shape/shape-guard.js';

suite('ShapeGuard', () => {
	test('isRecord refuses null, an array and a scalar', () => {
		assert.deepStrictEqual([null, undefined, [], 5, {}].map(value => ShapeGuard.isRecord(value)), [false, false, false, false, true]);
	});

	test('isListOf refuses one bad entry and a value that is no array', () => {
		const texts = (value: unknown): boolean => ShapeGuard.isListOf(value, ShapeGuard.isText);
		assert.deepStrictEqual([['a', 1], 'a', { length: 0 }, ['a'], []].map(texts), [false, false, false, true, true]);
	});

	test('isTextRecord refuses a value that is no string, and an array of strings', () => {
		assert.deepStrictEqual([{ a: 1 }, ['x'], null, { a: 'x' }, {}].map(value => ShapeGuard.isTextRecord(value)), [false, false, false, true, true]);
	});

	test('isErrorData refuses a missing or bad code or params', () => {
		const bad = [null, { code: 'x.y' }, { code: 'x.y', params: [] }, { code: 'x.y', params: { a: 1 } }, { code: 5, params: {} }, { params: {} }];
		assert.deepStrictEqual(bad.map(value => ShapeGuard.isErrorData(value)), bad.map(() => false));
		assert.strictEqual(ShapeGuard.isErrorData({ code: 'x.y', params: {} }), true);
	});
	test('isFlag refuses what only looks like one', () => {
		assert.deepStrictEqual([true, false, 0, '', 'true', undefined].map(value => ShapeGuard.isFlag(value)), [true, true, false, false, false, false]);
	});
});
