import * as assert from 'node:assert';
import {
	Html, MessageRouter, WebviewChannel, WebviewSurface,
	type HtmlView, type MessageHandler, type PageParts, type SurfaceOptions, type WebviewMessage,
} from 'md-artifacts-client-lib-ts/vscode';
import * as vscode from 'vscode';
import { MemoryLog } from '../support/memory-log.js';

interface EchoMessage extends WebviewMessage { readonly text: string }

/**
 * A page that says it is ready, answers each message, and tries two scripts that its own policy allows
 * and `WebviewSurface` must stop.
 */
class SampleView implements HtmlView<string> {
	constructor(private readonly html: Html) {}
	render(model: string, { nonce }: PageParts): string {
		return `<!DOCTYPE html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline';"></head>
<body><h1>${this.html.escape(model)}</h1>
<script nonce="${nonce}">
const host = acquireVsCodeApi();
window.addEventListener('message', ({ data }) => host.postMessage({ command: 'echo', text: data.command }));
host.postMessage({ command: 'echo', text: document.querySelector('h1').textContent });
host.postMessage({ command: 'echo', text: 5 });
</script>
<script>host.postMessage({ command: 'echo', text: 'no nonce' });</script>
<img src="x" onerror="host.postMessage({ command: 'echo', text: 'inline handler' })">
</body></html>`;
	}
}

class SampleSurface extends WebviewSurface<string> {
	protected readonly options: SurfaceOptions = { enableScripts: true, localResourceRoots: [] };
	protected styles(): readonly vscode.Uri[] { return []; }
}

suite('a sample panel', () => {
	test('renders, takes a valid message, drops an invalid one and closes', async function () {
		this.timeout(20_000);
		const texts: string[] = [];
		const log = new MemoryLog();
		const channel = new WebviewChannel(new Set());
		const seen = new vscode.EventEmitter<void>();
		const until = (text: string): Promise<void> => new Promise(resolve => {
			const check = (): void => { if (texts.includes(text)) { resolve(); } };
			seen.event(check);
			check();
		});
		const echo: MessageHandler<EchoMessage> = {
			command: 'echo',
			accepts: (message): message is EchoMessage => typeof message['text'] === 'string',
			handle: ({ text }) => { texts.push(text); seen.fire(); },
		};
		const html = new Html();
		const surface = new SampleSurface(channel, new SampleView(html), new MessageRouter([echo], { report: assert.fail }, log), html);
		const panel = vscode.window.createWebviewPanel('mda-test.sample', 'Sample', vscode.ViewColumn.One);
		let closed = 0;
		panel.onDidDispose(() => { closed += 1; });
		try {
			surface.attach(panel);
			surface.show('<b>one</b>');
			channel.post({ command: 'ping' });
			await until('ping');
			assert.deepStrictEqual(texts, ['<b>one</b>', 'ping']);
			assert.deepStrictEqual(log.lines, ['webview message dropped: wrong shape for echo']);

			// Hidden behind another tab the page is gone; what waits reaches it when it is back.
			const other = vscode.window.createWebviewPanel('mda-test.other', 'Other', vscode.ViewColumn.One);
			const hidden = new Promise<void>(resolve => { panel.onDidChangeViewState(() => { if (!panel.visible) { resolve(); } }); });
			if (panel.visible) { await hidden; }
			channel.post({ command: 'waited' });
			other.dispose();
			await until('waited');
		} finally {
			surface.dispose();
			seen.dispose();
		}
		assert.strictEqual(closed, 1);
		assert.ok(!texts.includes('no nonce') && !texts.includes('inline handler'));
	});
});
