import * as assert from 'node:assert';
import * as host from 'md-artifacts-client-lib-ts/vscode';
import * as vscode from 'vscode';

suite('vscode entry point', () => {
	test('loads by package name inside the extension host', () => {
		assert.ok(host);
		assert.ok(vscode.version);
	});

	// Here and not in `entry-points.test.ts`: `./vscode` cannot load on plain Node.
	test('exports these values, and no other', () => {
		assert.deepStrictEqual(Object.keys(host).sort(), [
			'CLIENT_MESSAGES', 'CommandRegistry', 'ErrorPresenter', 'ExtensionApp', 'Html', 'MessageCatalog', 'MessageRouter',
			'ModalConflictPrompt', 'OutputChannelLog', 'VaultWatcher', 'VsConfirmPrompt', 'VsNotifier', 'WebviewChannel',
			'WebviewScripts', 'WebviewSurface',
		]);
	});
});
