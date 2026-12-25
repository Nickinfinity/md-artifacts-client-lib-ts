import * as assert from 'node:assert';
import { Html } from '../../src/vscode/html.js';
import { WebviewScripts } from '../../src/vscode/webview-scripts.js';

const html = new Html();

/**
 * Evaluates the shared client script, so the shipped text is what runs.
 *
 * @returns The `esc` function of the snippet.
 * @example
 * loadEsc()('<'); // '&lt;'
 */
function loadEsc(): (s: string) => string {
	const factory = new Function(`${new WebviewScripts().esc}\nreturn esc;`) as () => (s: string) => string;
	return factory();
}

/**
 * Decodes the five entities `escape` produces, `&amp;` last.
 *
 * @param s - Escaped text.
 * @returns The plain text.
 * @example
 * decodeEntities('&lt;'); // '<'
 */
function decodeEntities(s: string): string {
	return s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
		.replaceAll('&#39;', "'").replaceAll('&amp;', '&');
}

suite('Html.escape', () => {
	const cases: readonly [string, string, string][] = [
		['ampersand', '&', '&amp;'],
		['less-than', '<', '&lt;'],
		['greater-than', '>', '&gt;'],
		['double quote', '"', '&quot;'],
		['single quote', "'", '&#39;'],
		['a script tag', '<script>alert(1)</script>', '&lt;script&gt;alert(1)&lt;/script&gt;'],
		['every character of a mixed string', `&<>"'`, '&amp;&lt;&gt;&quot;&#39;'],
		['an entity, escaped once', '&lt;', '&amp;lt;'],
		['a VK token', '<VK-host>', '&lt;VK-host&gt;'],
		['plain text, unchanged', 'const x = 1;', 'const x = 1;'],
		['the empty string', '', ''],
	];
	for (const [name, input, expected] of cases) {
		test(name, () => assert.strictEqual(html.escape(input), expected));
	}

	test('repeated calls are independent', () => {
		assert.deepStrictEqual(['<a>', '<a>', '<a>'].map(s => html.escape(s)), ['&lt;a&gt;', '&lt;a&gt;', '&lt;a&gt;']);
	});
});

suite('WebviewScripts.esc', () => {
	test('gives the same output as Html.escape on a mixed sample', () => {
		const sample = `it's "quoted" <tag> & more`;
		assert.strictEqual(loadEsc()(sample), html.escape(sample));
	});

	test('matches Html.escape for each of the five characters', () => {
		for (const ch of ['&', '<', '>', '"', "'"]) {
			assert.strictEqual(loadEsc()(ch), html.escape(ch));
		}
	});

	test('escapes an entity once, as Html.escape does', () => {
		assert.strictEqual(loadEsc()('&lt;'), html.escape('&lt;'));
	});

	for (const raw of [`He said "don't" & <run>`, 'value with "quotes" inside', "it's a value"]) {
		test(`round-trips ${raw}`, () => assert.strictEqual(decodeEntities(loadEsc()(raw)), raw));
	}

	test('keeps the bytes of the consumer script, so its lbl can follow', () => {
		assert.strictEqual(new WebviewScripts().esc,
			'\n  function esc(s) {\n    return String(s).replace(/&/g, \'&amp;\').replace(/</g, \'&lt;\').replace(/>/g, \'&gt;\')'
			+ '.replace(/"/g, \'&quot;\').replace(/\'/g, \'&#39;\');\n  }\n');
	});
});

suite('Html.scriptString', () => {
	test('neutralises a closing script tag', () => {
		assert.strictEqual(html.scriptString('</script><script>alert(1)'), '"<\\/script><script>alert(1)"');
	});

	test('leaves no closing tag in the script body', () => {
		assert.ok(!html.scriptString('</script>').includes('</'));
	});

	test('leaves no comment opener in the script body', () => {
		assert.ok(!html.scriptString('<!--').includes('<!--'));
	});

	test('evaluates back to the original', () => {
		for (const s of ['</script>', '<!--', 'Off', 'from: ', `a"b'c`]) {
			assert.strictEqual(new Function(`return ${html.scriptString(s)};`)(), s);
		}
	});

	test('removes every hostile sequence, not only the first', () => {
		const out = html.scriptString('</a><!--</script><!--');
		assert.strictEqual(out, '"<\\/a><\\!--<\\/script><\\!--"');
	});
});

suite('Html.styleLinks', () => {
	test('keeps the order, one tag per line', () => {
		assert.strictEqual(html.styleLinks(['/base.css', '/form.css']),
			'<link rel="stylesheet" href="/base.css">\n<link rel="stylesheet" href="/form.css">');
	});

	test('leaves out an empty entry', () => {
		assert.strictEqual(html.styleLinks(['', '/a.css', '']), '<link rel="stylesheet" href="/a.css">');
		assert.strictEqual(html.styleLinks([]), '');
	});

	test('escapes a quote in a URI', () => {
		assert.strictEqual(html.styleLinks(['/a"><script>.css']),
			'<link rel="stylesheet" href="/a&quot;&gt;&lt;script&gt;.css">');
	});
});

suite('Html.nonce', () => {
	test('is 32 letters and digits', () => {
		assert.match(html.nonce(), /^[A-Za-z0-9]{32}$/);
	});

	test('differs on each of 200 calls', () => {
		assert.strictEqual(new Set(Array.from({ length: 200 }, () => html.nonce())).size, 200);
	});

	test('does not come from Math.random', () => {
		const random = Math.random;
		Math.random = () => 0;
		try {
			assert.notStrictEqual(html.nonce(), html.nonce());
		} finally {
			Math.random = random;
		}
	});
});
