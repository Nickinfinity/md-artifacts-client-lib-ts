import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { WebviewMessage } from '../../src/vscode/message-handler.js';
import { WebviewChannel } from '../../src/vscode/webview-channel.js';
import { FakeWebviewView } from '../support/fake-webview-view.js';

/** A page that sends back every command it gets. */
const ECHO_PAGE = `<!DOCTYPE html><script>
const host = acquireVsCodeApi();
window.addEventListener('message', ({ data }) => host.postMessage(data.command));
</script>`;

suite('WebviewChannel', () => {
	let channel: WebviewChannel;
	let panels: vscode.WebviewPanel[];

	setup(() => {
		channel = new WebviewChannel(new Set(['sectionSaved', 'blockUpdated']));
		panels = [];
	});

	teardown(() => {
		channel.dispose();
		for (const panel of panels) { panel.dispose(); }
	});

	/**
	 * Opens a real panel that is closed after the test.
	 *
	 * @returns The panel, with a page that echoes.
	 * @example
	 * const panel = open();
	 */
	const open = (): vscode.WebviewPanel => {
		const panel = vscode.window.createWebviewPanel('mda-test.channel', 'Channel', vscode.ViewColumn.One, { enableScripts: true });
		panel.webview.html = ECHO_PAGE;
		panels.push(panel);
		return panel;
	};

	/**
	 * Waits for one command to come back from a page.
	 *
	 * @param panel - A panel with the echo page.
	 * @param command - The command.
	 * @returns Resolves when it has come.
	 * @example
	 * await echoed(panel, 'a');
	 */
	const echoed = (panel: vscode.WebviewPanel, command: string): Promise<void> => new Promise(resolve => {
		panel.webview.onDidReceiveMessage((got: unknown) => { if (got === command) { resolve(); } });
	});

	/**
	 * Posts while there is no page, then attaches a view on screen.
	 *
	 * @param messages - What to post.
	 * @returns What the view got.
	 * @example
	 * queued({ command: 'a' });
	 */
	const queued = (...messages: WebviewMessage[]): unknown[] => {
		for (const message of messages) { channel.post(message); }
		const view = new FakeWebviewView(true);
		channel.attach(view);
		return view.posted;
	};

	test('what is posted before there is a page goes out on attach', () => {
		assert.deepStrictEqual(queued({ command: 'fileUpdated', artifact: 'a' }), [{ command: 'fileUpdated', artifact: 'a' }]);
	});

	test('of one command only the last message waits, in the place of the first', () => {
		assert.deepStrictEqual(
			queued({ command: 'fileUpdated', artifact: 'stale' }, { command: 'updateVars' }, { command: 'fileUpdated', artifact: 'fresh' }),
			[{ command: 'fileUpdated', artifact: 'fresh' }, { command: 'updateVars' }],
		);
	});

	test('every message of an event command waits, in order', () => {
		const messages = [
			{ command: 'sectionSaved', section: 'title' },
			{ command: 'blockUpdated', index: 0 },
			{ command: 'sectionSaved', section: 'description' },
			{ command: 'blockUpdated', index: 1 },
		];
		assert.deepStrictEqual(queued(...messages), messages);
	});

	test('a page on screen gets a message at once, and once', () => {
		const view = new FakeWebviewView(true);
		channel.attach(view);
		channel.post({ command: 'live' });
		view.turn(true);
		assert.deepStrictEqual(view.posted, [{ command: 'live' }]);
	});

	test('a hidden view gets what waits when it is on screen', () => {
		const view = new FakeWebviewView(false);
		channel.attach(view);
		channel.post({ command: 'a' });
		assert.deepStrictEqual(view.posted, []);
		view.turn(true);
		assert.deepStrictEqual(view.posted, [{ command: 'a' }]);
	});

	test('a post after a view was closed reaches the next one', () => {
		const closed = new FakeWebviewView(true);
		channel.attach(closed);
		closed.close();
		channel.post({ command: 'a' });
		const next = new FakeWebviewView(true);
		channel.attach(next);
		assert.deepStrictEqual(next.posted, [{ command: 'a' }]);
	});

	test('the last view no longer counts', () => {
		const last = new FakeWebviewView(false);
		const next = new FakeWebviewView(false);
		channel.attach(last);
		channel.attach(next);
		channel.post({ command: 'a' });
		last.turn(true);
		last.close();
		assert.deepStrictEqual([last.posted, next.posted], [[], []]);
		next.turn(true);
		assert.deepStrictEqual(next.posted, [{ command: 'a' }]);
	});

	test('a post after a panel was closed throws nothing and reaches the next one', async function () {
		this.timeout(20_000);
		const closed = open();
		channel.attach(closed);
		closed.dispose();
		channel.post({ command: 'a' });
		const next = open();
		const back = echoed(next, 'a');
		channel.attach(next);
		await back;
	});

	test('a panel behind another tab gets what waits when it is back', async function () {
		this.timeout(20_000);
		const panel = open();
		channel.attach(panel);
		const first = echoed(panel, 'first');
		channel.post({ command: 'first' });
		await first;
		const hidden = new Promise<void>(resolve => { panel.onDidChangeViewState(() => { if (!panel.visible) { resolve(); } }); });
		const other = open();
		if (panel.visible) { await hidden; }
		channel.post({ command: 'waited' });
		const waited = echoed(panel, 'waited');
		other.dispose();
		await waited;
	});

	test('clear drops what waits', () => {
		channel.post({ command: 'a' });
		channel.clear();
		assert.deepStrictEqual(queued({ command: 'b' }), [{ command: 'b' }]);
	});

	test('after dispose nothing goes out', () => {
		const view = new FakeWebviewView(false);
		channel.attach(view);
		channel.post({ command: 'a' });
		channel.dispose();
		view.turn(true);
		channel.post({ command: 'b' });
		const next = new FakeWebviewView(true);
		channel.attach(next);
		channel.post({ command: 'c' });
		assert.deepStrictEqual([view.posted, next.posted], [[], []]);
	});
});
