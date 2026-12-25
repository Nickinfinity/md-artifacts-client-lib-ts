import * as assert from 'node:assert';
import { LanguageCatalog } from '../../src/core/language/language-catalog.js';
import { LANGUAGE_TABLES } from '../../src/core/language/language-tables.js';

// Literal pins of the Snippets tables. A row added or dropped on either side fails here.
const ALIAS: readonly (readonly [string, string])[] = [
	['js', 'javascript'], ['node', 'javascript'], ['mjs', 'javascript'], ['cjs', 'javascript'],
	['jsx', 'javascriptreact'], ['ts', 'typescript'], ['tsx', 'typescriptreact'],
	['py', 'python'], ['py3', 'python'], ['rb', 'ruby'], ['rs', 'rust'], ['golang', 'go'],
	['sh', 'shellscript'], ['shell', 'shellscript'], ['bash', 'shellscript'], ['zsh', 'shellscript'],
	['yml', 'yaml'], ['md', 'markdown'], ['c++', 'cpp'], ['c#', 'csharp'], ['cs', 'csharp'],
	['kt', 'kotlin'], ['objc', 'objective-c'], ['objcpp', 'objective-cpp'],
	['ps1', 'powershell'], ['htm', 'html'],
];

const FENCE: readonly (readonly [string, string])[] = [
	['typescriptreact', 'tsx'], ['javascriptreact', 'jsx'], ['shellscript', 'bash'],
	['dockerfile', 'dockerfile'], ['objective-c', 'objc'], ['objective-cpp', 'objcpp'],
];

const EXTENSION: readonly (readonly [string, string])[] = [
	['javascript', 'js'], ['javascriptreact', 'jsx'], ['typescript', 'ts'], ['typescriptreact', 'tsx'],
	['python', 'py'], ['ruby', 'rb'], ['rust', 'rs'], ['go', 'go'], ['java', 'java'], ['csharp', 'cs'],
	['cpp', 'cpp'], ['c', 'c'], ['kotlin', 'kt'], ['swift', 'swift'], ['php', 'php'],
	['shellscript', 'sh'], ['powershell', 'ps1'], ['yaml', 'yml'], ['json', 'json'], ['html', 'html'],
	['css', 'css'], ['scss', 'scss'], ['sql', 'sql'], ['markdown', 'md'], ['xml', 'xml'],
	['objective-c', 'm'], ['objective-cpp', 'mm'], ['dockerfile', 'dockerfile'], ['plaintext', 'txt'],
];

suite('LanguageTables', () => {
	test('alias holds exactly the pinned pairs', () => {
		assert.deepStrictEqual(LANGUAGE_TABLES.alias, Object.fromEntries(ALIAS));
	});

	test('fence holds exactly the pinned pairs', () => {
		assert.deepStrictEqual(LANGUAGE_TABLES.fence, Object.fromEntries(FENCE));
	});

	test('extension holds exactly the pinned pairs', () => {
		assert.deepStrictEqual(LANGUAGE_TABLES.extension, Object.fromEntries(EXTENSION));
	});

	test('genericFences holds the fences that name no language', () => {
		assert.deepStrictEqual([...LANGUAGE_TABLES.genericFences], ['', 'code']);
	});

	test('the tables object is frozen', () => {
		assert.ok(Object.isFrozen(LANGUAGE_TABLES));
	});

	test('alias is frozen', () => {
		assert.ok(Object.isFrozen(LANGUAGE_TABLES.alias));
	});

	test('fence is frozen', () => {
		assert.ok(Object.isFrozen(LANGUAGE_TABLES.fence));
	});

	test('extension is frozen', () => {
		assert.ok(Object.isFrozen(LANGUAGE_TABLES.extension));
	});
});

suite('LanguageCatalog', () => {
	let catalog: LanguageCatalog;

	setup(() => {
		catalog = new LanguageCatalog(LANGUAGE_TABLES);
	});

	test('normalize resolves every alias', () => {
		for (const [raw, id] of ALIAS) {
			assert.strictEqual(catalog.normalize(raw), id, raw);
		}
	});

	test('normalize lowercases, known or not', () => {
		assert.strictEqual(catalog.normalize('Python'), 'python');
		assert.strictEqual(catalog.normalize('JS'), 'javascript');
		assert.strictEqual(catalog.normalize('javascript'), 'javascript');
		assert.strictEqual(catalog.normalize('Zig'), 'zig');
	});

	test('toFence maps every fence row', () => {
		for (const [id, fence] of FENCE) {
			assert.strictEqual(catalog.toFence(id), fence, id);
		}
	});

	test('toFence passes other ids through unchanged', () => {
		for (const id of ['javascript', 'typescript', 'python', '', 'Some-Unknown']) {
			assert.strictEqual(catalog.toFence(id), id);
		}
	});

	// Guard 1: the fence written for an id reads back as that id.
	test('every fence round-trips to its own id', () => {
		const ids = Object.keys(LANGUAGE_TABLES.fence);
		assert.strictEqual(ids.length, FENCE.length);
		for (const id of ids) {
			assert.strictEqual(catalog.normalize(catalog.toFence(id)), id);
		}
	});

	// Guard 2: `extension` gets canonical ids, so a row keyed on a fence is never hit.
	test('no extension row is keyed on a fence', () => {
		const fences = Object.entries(LANGUAGE_TABLES.fence).filter(([id, fence]) => id !== fence).map(([, fence]) => fence);
		assert.deepStrictEqual(Object.keys(LANGUAGE_TABLES.extension).filter(id => fences.includes(id)), []);
		assert.strictEqual(catalog.extension('objective-c'), 'm');
	});

	test('extension maps every extension row', () => {
		for (const [id, extension] of EXTENSION) {
			assert.strictEqual(catalog.extension(id), extension, id);
		}
	});

	test('extension uses a filename-safe unknown id, else txt', () => {
		assert.strictEqual(catalog.extension('zig'), 'zig');
		assert.strictEqual(catalog.extension('weird-id!'), 'txt');
		assert.strictEqual(catalog.extension('../x'), 'txt');
		assert.strictEqual(catalog.extension(''), 'txt');
	});

	const known = ['javascript', 'typescript', 'python', 'json', 'plaintext'];

	test('resolve takes the first candidate that names a known language', () => {
		assert.strictEqual(catalog.resolve(['js', 'python'], known), 'javascript');
		assert.strictEqual(catalog.resolve(['madeuplang', 'python'], known), 'python');
		assert.strictEqual(catalog.resolve([undefined, 'TS'], known), 'typescript');
	});

	test('resolve skips generic fences, even when known lists them', () => {
		assert.strictEqual(catalog.resolve(['Code', 'python'], [...known, 'code']), 'python');
		assert.strictEqual(catalog.resolve(['', 'typescript'], [...known, '']), 'typescript');
	});

	test('resolve answers plaintext when nothing matches', () => {
		assert.strictEqual(catalog.resolve([], known), 'plaintext');
		assert.strictEqual(catalog.resolve([undefined, undefined], known), 'plaintext');
		assert.strictEqual(catalog.resolve(['madeuplang'], known), 'plaintext');
	});

	test('an inherited key is not a language', () => {
		for (const key of ['constructor', '__proto__']) {
			assert.strictEqual(catalog.toFence(key), key);
			assert.strictEqual(catalog.normalize(key), key);
			assert.strictEqual(catalog.resolve([key], known), 'plaintext');
		}
		assert.strictEqual(catalog.extension('constructor'), 'constructor');
		assert.strictEqual(catalog.extension('__proto__'), 'txt');
	});
});
