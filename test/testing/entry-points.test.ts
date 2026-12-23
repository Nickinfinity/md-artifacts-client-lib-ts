import * as assert from 'node:assert';
import * as core from 'md-artifacts-client-lib-ts/core';
import * as testing from 'md-artifacts-client-lib-ts/testing';

suite('entry points', () => {
	test('core and testing load by package name', () => {
		assert.ok(core);
		assert.strictEqual(typeof testing.RuleReport, 'function');
	});
});
