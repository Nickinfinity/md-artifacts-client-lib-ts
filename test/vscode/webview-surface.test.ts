import * as assert from 'node:assert';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as vscode from 'vscode';
import { Html } from '../../src/vscode/html.js';
import type { HtmlView, PageParts } from '../../src/vscode/html-view.js';
import { WebviewChannel } from '../../src/vscode/webview-channel.js';
import { WebviewSurface, type SurfaceOptions } from '../../src/vscode/webview-surface.js';
import { FakeWebviewView } from '../support/fake-webview-view.js';

const ROOT = vscode.Uri.file('/ext/media');

/**
 * Stands for the router: keeps what the page sent and lets a test wait for it.
 *
 * Pattern: Command (test double)
 *
 * @example
 * const inbox = new Inbox();
 */
class Inbox {
	readonly got: unknown[] = [];
	private readonly came = new vscode.EventEmitter<void>();

	/**
	 * Takes a message.
	 *
	 * @param raw - What the page sent.
	 * @returns At once.
	 * @example
	 * await inbox.route({ command: 'a' });
	 */
	route(raw: unknown): Promise<void> {
		this.got.push(raw);
		this.came.fire();
		return Promise.resolve();
	}

	/**
	 * Waits for a message.
	 *
	 * @param text - The text of the message.
	 * @returns Resolves once it has come.
	 * @example
	 * await inbox.until('end');
	 */
	until(text: string): Promise<void> {
		return new Promise(resolve => {
			const check = (): void => { if (this.got.includes(text)) { resolve(); } };
			this.came.event(check);
			check();
		});
	}
}

/**
 * Writes the page a test asks for, and keeps what it got and gave.
 *
 * Pattern: Composite (test double)
 *
 * @example
 * const view = new RecordingView();
 */
class RecordingView implements HtmlView<string> {
	readonly parts: PageParts[] = [];
	readonly written: string[] = [];
	write = (model: string, { nonce }: PageParts): string => `<p>${model} ${nonce}</p>`;

	/** @inheritdoc */
	render(model: string, page: PageParts): string {
		this.parts.push(page);
		const written = this.write(model, page);
		this.written.push(written);
		return written;
	}
}

/**
 * The smallest screen.
 *
 * Pattern: Template Method (test double)
 *
 * @example
 * const surface = new TestSurface(channel, view, inbox, new Html());
 */
class TestSurface extends WebviewSurface<string> {
	protected readonly options: SurfaceOptions = { enableScripts: true, localResourceRoots: [ROOT] };

	/** @inheritdoc */
	protected styles(model: string): readonly vscode.Uri[] {
		return [vscode.Uri.joinPath(ROOT, 'base.css'), vscode.Uri.joinPath(ROOT, `${model}.css`)];
	}
}

/**
 * Writes a page with the three ways to run a script that the tests watch. `end` comes last: the load
 * event waits for the image, with its handler, and for a frame.
 *
 * @param nonce - The nonce of the render.
 * @param start - What stands before the body.
 * @param body - More of the body.
 * @returns The page.
 * @example
 * hostile(nonce, '<!DOCTYPE html><html><head></head>');
 */
const hostile = (nonce: string, start: string, body = ''): string => `${start}<body>
<script nonce="${nonce}">const host = acquireVsCodeApi(); host.postMessage('nonce');</script>
<script>host.postMessage('no nonce');</script>
<img src="x" onerror="host.postMessage('inline handler')">${body}
<script nonce="${nonce}">window.addEventListener('load', () => host.postMessage('end'));</script>
</body></html>`;

/**
 * Writes a policy tag of a view.
 *
 * @param content - The policy.
 * @returns The tag.
 * @example
 * meta("script-src 'unsafe-inline'");
 */
const meta = (content: string): string => `<meta http-equiv="Content-Security-Policy" content="${content}">`;
const LOOSE = meta("default-src 'none'; script-src 'unsafe-inline'");

/**
 * Writes what the webview must get for a page.
 *
 * @param nonce - The nonce of the render.
 * @param written - What the view wrote.
 * @returns Our policy, a line break, and the page, unchanged.
 * @example
 * guarded(nonce, '<p>one</p>');
 */
const guarded = (nonce: string, written: string): string =>
	`<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${nonce}'; frame-src 'none'; object-src 'none'; base-uri 'none'">\n${written}`;

/** How each hostile page begins. */
const HOSTILE: readonly (readonly [string, string])[] = [
	['no policy', '<!DOCTYPE html><html><head></head>'],
	["script-src 'unsafe-inline'", `<!DOCTYPE html><html><head>${LOOSE}</head>`],
	['its policy in a comment', `<!DOCTYPE html><html><head><!-- ${meta("script-src 'none'")} --></head>`],
	['<html x="> that swallows its policy', `<!DOCTYPE html><html x="><head>${LOOSE}</head>`],
	['<htmlx>', `<!DOCTYPE html><htmlx><head>${LOOSE}</head>`],
	['script&#45;src', `<!DOCTYPE html><html><head>${meta("default-src 'none'; script&#45;src 'unsafe-inline'")}</head>`],
	['U+00A0 before its policy', `<!DOCTYPE html><html><head>\u00a0${LOOSE}</head>`],
];

suite('WebviewSurface', () => {
	let channel: WebviewChannel;
	let view: RecordingView;
	let inbox: Inbox;
	let surface: TestSurface;
	let panels: vscode.WebviewPanel[];
	let server: Server | undefined;

	setup(() => {
		channel = new WebviewChannel(new Set());
		view = new RecordingView();
		inbox = new Inbox();
		surface = new TestSurface(channel, view, inbox, new Html());
		panels = [];
	});

	teardown(() => {
		surface.dispose();
		for (const panel of panels) { panel.dispose(); }
		server?.closeAllConnections();
		server?.close();
		server = undefined;
	});

	/**
	 * Opens a real panel that is closed after the test.
	 *
	 * @returns The panel.
	 * @example
	 * const panel = open();
	 */
	const open = (): vscode.WebviewPanel => {
		const panel = vscode.window.createWebviewPanel('mda-test.surface', 'Surface', vscode.ViewColumn.One);
		panels.push(panel);
		return panel;
	};

	test('a page is our policy, a line break, and what the view wrote, with a new nonce each time', () => {
		const place = new FakeWebviewView(true);
		surface.attach(place);
		surface.show('one');
		surface.show('two');
		const [first, second] = view.parts.map(({ nonce }) => nonce);
		assert.notStrictEqual(first, second);
		assert.deepStrictEqual(place.pages, view.parts.map(({ nonce }, index) => guarded(nonce, view.written[index]!)));
	});

	test('the view gets the source and the style sheets in order; the webview gets the options', () => {
		const place = new FakeWebviewView(true);
		surface.show('one');
		surface.attach(place);
		assert.deepStrictEqual(place.options, { enableScripts: true, localResourceRoots: [ROOT] });
		assert.strictEqual(view.parts[0]!.cspSource, 'fake-source');
		assert.strictEqual(view.parts[0]!.styles, [
			'<link rel="stylesheet" href="webview:/ext/media/base.css">',
			'<link rel="stylesheet" href="webview:/ext/media/one.css">',
		].join('\n'));
	});

	test('attach sets the options, then listens, then sets the page, then sends what waited', () => {
		const place = new FakeWebviewView(true);
		const steps: PropertyKey[] = [];
		const watched = new Set<PropertyKey>(['options', 'onDidReceiveMessage', 'html', 'postMessage']);
		const note = (key: PropertyKey): void => { if (watched.has(key)) { steps.push(key); } };
		Object.defineProperty(place, 'webview', {
			value: new Proxy(place.webview, {
				get: (target, key) => { note(key); return Reflect.get(target, key) as unknown; },
				set: (target, key, value) => { note(key); return Reflect.set(target, key, value); },
			}),
		});
		surface.show('one');
		channel.post({ command: 'a' });
		surface.attach(place);
		assert.deepStrictEqual(steps, ['options', 'onDidReceiveMessage', 'html', 'postMessage']);
	});

	test('options without resource roots do not compile', () => {
		// @ts-expect-error -- VS Code would open the whole workspace to such a page.
		const options: SurfaceOptions = { enableScripts: true };
		assert.ok(options);
	});

	for (const [name, start] of HOSTILE) {
		test(`only the script with the nonce runs: ${name}`, async function () {
			this.timeout(20_000);
			view.write = (_model, { nonce }) => hostile(nonce, start);
			const panel = open();
			surface.attach(panel);
			surface.show('one');
			await inbox.until('end');
			assert.deepStrictEqual(inbox.got, ['nonce', 'end']);
			assert.strictEqual(panel.webview.html, guarded(view.parts[0]!.nonce, view.written[0]!));
		});
	}

	test('a frame of a page asks no server', async function () {
		this.timeout(20_000);
		let requests = 0;
		server = createServer((_request, response) => { requests += 1; response.end('<p>framed</p>'); });
		await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
		const { port } = server.address() as AddressInfo;
		view.write = (_model, { nonce }) =>
			hostile(nonce, '<!DOCTYPE html><html><head></head>', `<iframe src="http://127.0.0.1:${port}/"></iframe>`);
		surface.attach(open());
		surface.show('one');
		await inbox.until('end');
		assert.strictEqual(requests, 0);
	});

	test('the next view gets the model and what waited, after the page', () => {
		const closed = new FakeWebviewView(true);
		surface.attach(closed);
		surface.show('one');
		closed.close();
		channel.post({ command: 'a' });
		const next = new FakeWebviewView(true);
		surface.attach(next);
		assert.ok(next.pages[0]!.includes('<p>one '));
		assert.deepStrictEqual(next.posted, [{ command: 'a' }]);
	});

	test('a show after a view was closed writes to no closed page and reaches the next view', () => {
		const closed = new FakeWebviewView(true);
		surface.attach(closed);
		surface.show('one');
		closed.close();
		surface.show('two');
		assert.strictEqual(closed.pages.length, 1);
		const next = new FakeWebviewView(true);
		surface.attach(next);
		assert.strictEqual(next.pages.length, 1);
		assert.ok(next.pages[0]!.includes('<p>two '));
	});

	test('the last place no longer counts', () => {
		const last = new FakeWebviewView(true);
		const next = new FakeWebviewView(true);
		surface.attach(last);
		surface.attach(next);
		last.send('from the last');
		last.close();
		surface.show('one');
		next.send('from the next');
		assert.deepStrictEqual([last.pages, next.pages.length], [[], 1]);
		assert.deepStrictEqual(inbox.got, ['from the next']);
	});

	test('show drops what waited', () => {
		const place = new FakeWebviewView(false);
		surface.attach(place);
		channel.post({ command: 'old' });
		surface.show('one');
		channel.post({ command: 'new' });
		place.turn(true);
		assert.deepStrictEqual(place.posted, [{ command: 'new' }]);
	});

	test('a page that fails in show changes nothing', () => {
		const place = new FakeWebviewView(false);
		surface.attach(place);
		surface.show('one');
		channel.post({ command: 'a' });
		view.write = () => { throw new Error('no page'); };
		assert.throws(() => surface.show('two'), /no page/);
		assert.strictEqual(place.pages.length, 1);
		place.turn(true);
		assert.deepStrictEqual(place.posted, [{ command: 'a' }]);
		view.write = model => model;
		const next = new FakeWebviewView(true);
		surface.attach(next);
		assert.ok(next.pages[0]!.endsWith('\none'));
	});

	test('a page that fails in attach leaves surface and channel in the new place', () => {
		const last = new FakeWebviewView(true);
		const next = new FakeWebviewView(true);
		surface.attach(last);
		surface.show('one');
		const write = view.write;
		view.write = () => { throw new Error('no page'); };
		assert.throws(() => surface.attach(next), /no page/);
		next.send('in');
		last.send('gone');
		channel.post({ command: 'a' });
		assert.deepStrictEqual([next.pages, next.posted, inbox.got], [[], [{ command: 'a' }], ['in']]);
		view.write = write;
		surface.show('two');
		assert.strictEqual(next.pages.length, 1);
		assert.strictEqual(last.pages.length, 1);
	});

	test('closing the panel ends the screen, once', () => {
		let ended = 0;
		surface.onDidDispose(() => { ended += 1; });
		const panel = open();
		surface.attach(panel);
		panel.dispose();
		assert.strictEqual(ended, 1);
		surface.dispose();
		channel.post({ command: 'a' });
		const next = new FakeWebviewView(true);
		surface.attach(next);
		surface.show('one');
		assert.deepStrictEqual([ended, next.pages, next.posted], [1, [], []]);
	});

	test('dispose closes the panel', () => {
		let closed = 0;
		let ended = 0;
		const panel = open();
		panel.onDidDispose(() => { closed += 1; });
		surface.onDidDispose(() => { ended += 1; });
		surface.attach(panel);
		surface.dispose();
		surface.dispose();
		assert.deepStrictEqual([closed, ended], [1, 1]);
	});

	test('after dispose nothing goes in or out', () => {
		const place = new FakeWebviewView(false);
		surface.attach(place);
		surface.show('one');
		channel.post({ command: 'a' });
		surface.dispose();
		place.turn(true);
		place.send('late');
		surface.show('two');
		channel.post({ command: 'b' });
		const next = new FakeWebviewView(true);
		surface.attach(next);
		assert.deepStrictEqual([place.pages.length, place.posted, next.pages, next.posted, inbox.got], [1, [], [], [], []]);
	});
});
