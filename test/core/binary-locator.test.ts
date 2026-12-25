import * as assert from 'node:assert';
import { PathStep, SettingStep, type ExecutableProbe, type LocateResult } from '../../src/core/engine/binary-locator.js';

/** An injected probe that records every path it is asked about. */
function probe(executable: readonly string[] = []): ExecutableProbe & { readonly calls: string[] } {
	const calls: string[] = [];
	return { calls, isExecutable: p => { calls.push(p); return executable.includes(p); } };
}

/** The chain as a consumer builds it: setting first, then `PATH`. */
function locate(setting: string, envPath: string | undefined, platform: NodeJS.Platform, p: ExecutableProbe): LocateResult {
	return new SettingStep(setting, platform, p, new PathStep(envPath, platform, p)).locate();
}

suite('BinaryLocator chain', () => {

	test('PATH lookup skips relative and empty entries', () => {
		const p = probe(['./mda', 'mda', '/usr/bin/mda']);
		assert.deepStrictEqual(locate('', '.:/usr/bin', 'linux', p), { kind: 'found', path: '/usr/bin/mda' });
	});

	test('relative PATH entry is never probed', () => {
		const p = probe(['/usr/bin/mda']);
		locate('', '.::bin:~/bin: :/usr/bin', 'linux', p);
		assert.deepStrictEqual(p.calls, ['/usr/bin/mda']);
	});

	test('relative setting is invalid and never probed', () => {
		for (const setting of ['./mda', '~/mda', ' ', 'mda']) {
			const p = probe([setting, '/usr/bin/mda']);
			assert.deepStrictEqual(locate(setting, '/usr/bin', 'linux', p), { kind: 'invalid-setting', path: setting });
			assert.deepStrictEqual(p.calls, [], setting);
		}
	});

	test('bad absolute setting is probed once and does not fall back to PATH', () => {
		const p = probe(['/usr/bin/mda']);
		assert.deepStrictEqual(locate('/opt/x/mda', '/usr/bin', 'linux', p), { kind: 'invalid-setting', path: '/opt/x/mda' });
		assert.deepStrictEqual(p.calls, ['/opt/x/mda']);
	});

	test('win32 tries mda.exe only, no PATHEXT', () => {
		assert.deepStrictEqual(locate('', 'C:\\tools', 'win32', probe(['C:\\tools\\mda.cmd'])), { kind: 'not-found' });
		assert.deepStrictEqual(
			locate('', 'rel;C:\\tools', 'win32', probe(['C:\\tools\\mda.exe'])),
			{ kind: 'found', path: 'C:\\tools\\mda.exe' });
	});

	test('platform picks the path rules, not the host', () => {
		assert.deepStrictEqual(
			locate('C:\\x\\mda.exe', undefined, 'win32', probe(['C:\\x\\mda.exe'])),
			{ kind: 'found', path: 'C:\\x\\mda.exe' });
		const p = probe();
		assert.strictEqual(locate('C:\\x\\mda.exe', undefined, 'linux', p).kind, 'invalid-setting');
		assert.deepStrictEqual(p.calls, []);
	});

	test('good setting wins; undefined PATH is not-found', () => {
		assert.deepStrictEqual(locate('/opt/mda', undefined, 'darwin', probe(['/opt/mda'])), { kind: 'found', path: '/opt/mda' });
		assert.deepStrictEqual(locate('', undefined, 'darwin', probe()), { kind: 'not-found' });
	});

	test('a PATH miss asks next; a hit does not', () => {
		const answer: LocateResult = { kind: 'found', path: '/next/mda' };
		const next = { locate: () => answer };
		assert.strictEqual(new PathStep('/usr/bin', 'linux', probe(), next).locate(), answer);
		assert.deepStrictEqual(
			new PathStep('/usr/bin', 'linux', probe(['/usr/bin/mda']), next).locate(),
			{ kind: 'found', path: '/usr/bin/mda' });
	});
});
