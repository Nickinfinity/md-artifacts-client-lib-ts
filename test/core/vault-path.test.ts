import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import { VaultPath } from '../../src/core/vault/vault-path.js';

/**
 * Asserts a `client.protocol` refusal.
 *
 * @param relative - The value to refuse.
 * @param shown - What `params.path` must carry.
 * @param root - The vault root.
 * @example
 * refuses('..', '..');
 */
const refuses = (relative: unknown, shown: string, root = '/v'): void => {
	assert.throws(() => VaultPath.fromRelative(relative, root), (error: unknown) => {
		assert.ok(error instanceof EngineRequestError, String(error));
		assert.deepStrictEqual(error.data, { code: 'client.protocol', params: { path: shown } });
		return true;
	});
};

suite('VaultPath.fromRelative', () => {
	test('refuses a hostile path', () => {
		for (const hostile of ['../../etc/passwd', '/etc/passwd', 'Snippets/../../x', 'a\\..\\b', '', '.', 'a/./b', 'a//b', 'a\0b']) {
			refuses(hostile, hostile);
		}
	});

	test('refuses a path of very many segments', () => {
		const hostile = '../'.repeat(300000) + 'b';
		refuses(hostile, hostile);
	});

	test('a colon is refused on Windows only, where it names a drive or a stream', () => {
		for (const name of ['a/C:x', 'a/D:/x', 'a.md:stream']) {
			if (process.platform === 'win32') {
				refuses(name, name);
			} else {
				assert.strictEqual(VaultPath.fromRelative(name, '/v').relative, name);
			}
		}
	});

	test('shows only the type of a value that is no string', () => {
		refuses(5, '(number)');
		refuses(JSON.parse('{"toString":1,"valueOf":1}'), '(object)');
	});

	test('round-trips one segment and more', () => {
		for (const relative of ['Snippets/a.md', 'a.md']) {
			const found = VaultPath.fromRelative(relative, '/v');
			assert.strictEqual(found.absolute, path.resolve('/v', relative));
			assert.strictEqual(VaultPath.fromAbsolute(found.absolute, '/v')?.relative, relative);
		}
	});
});

suite('VaultPath.fromAbsolute', () => {
	test('rejects escapes, siblings and the root', () => {
		assert.strictEqual(VaultPath.fromAbsolute('/v/../etc/passwd', '/v'), undefined);
		assert.strictEqual(VaultPath.fromAbsolute('/vault2/Snippets/a.md', '/vault'), undefined);
		assert.strictEqual(VaultPath.fromAbsolute('/v', '/v'), undefined);
		assert.strictEqual(VaultPath.fromAbsolute('/v/Snippets/a.md', '/v')?.relative, 'Snippets/a.md');
	});

	test('refuses a backslash and a NUL', function () {
		if (process.platform === 'win32') { this.skip(); }
		assert.strictEqual(VaultPath.fromAbsolute('/v/a\\b.md', '/v'), undefined);
		assert.strictEqual(VaultPath.fromAbsolute('/v/a\0b', '/v'), undefined);
	});
});

suite('VaultPath with a relative or empty root (D-28)', () => {
	let cwd = '';
	setup(() => {
		cwd = process.cwd();
		process.chdir('/');
	});
	teardown(() => process.chdir(cwd));

	test('nothing is contained', () => {
		assert.strictEqual(VaultPath.isWithin('', '/etc/passwd'), false);
		assert.strictEqual(VaultPath.isWithin('etc', '/etc/passwd'), false);
		assert.strictEqual(VaultPath.isWithin('/', 'etc/passwd'), false);
		assert.strictEqual(VaultPath.fromAbsolute('/etc/passwd', ''), undefined);
		refuses('a.md', 'a.md', '');
	});
});

suite('VaultPath.isWithin', () => {
	const cases: readonly (readonly [string, string, boolean])[] = [
		['/vault', '/vault/Snippets/a.md', true],
		['/vault', '/vault/a/b/c/d.md', true],
		['/', '/etc/x', true],
		['/vault', '/vault', true],
		['/vault/', '/vault/Snippets/a.md', true],
		['/vault/', '/vault-backup/a.md', false],
		['/vault', '/vault-backup/a.md', false],
		['/vault', '/etc/passwd', false],
		['/vault', '/vault/../etc/passwd', false],
		['/vault', '/vault/Snippets/../Commands/a.md', true],
		['/vault', '/vault/%2e%2e/etc/passwd', true],
		['/vault', '/etc/%2e%2e/passwd', false],
		['/vault/Snippets', '/vault', false],
	];

	test('answers each containment case', () => {
		for (const [root, candidate, expected] of cases) {
			assert.strictEqual(VaultPath.isWithin(root, candidate), expected, `${root} <- ${candidate}`);
		}
	});
});

suite('containment rule is declared exactly once', () => {
	test('no other src/ file spells the prefix-with-separator rule', () => {
		const src = path.resolve('src');
		const offenders = fs.readdirSync(src, { recursive: true, encoding: 'utf8' })
			.filter(file => file.endsWith('.ts') && file !== path.join('core', 'vault', 'vault-path.ts'))
			.filter(file => fs.readFileSync(path.join(src, file), 'utf8').includes('endsWith(path.sep)'));
		assert.deepStrictEqual(offenders, []);
	});
});
