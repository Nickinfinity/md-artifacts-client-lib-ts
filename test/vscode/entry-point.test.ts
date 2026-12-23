import * as assert from 'node:assert';
import * as host from 'md-artifacts-client-lib-ts/vscode';
import * as vscode from 'vscode';

suite('vscode entry point', () => {
	test('loads by package name inside the extension host', () => {
		assert.ok(host);
		assert.ok(vscode.version);
	});
});
