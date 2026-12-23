import * as assert from 'node:assert';
import * as fs from 'node:fs';
import { MdaClientFactory } from '../../../src/core/client/mda-client-factory.js';
import { EngineFixtures } from '../../support/engine-fixtures.js';
import { MemoryLog } from '../../support/memory-log.js';
import { Rejection } from '../../support/rejection.js';
import { TempFolder } from '../../support/temp-folder.js';
suite('MdaClientFactory', () => {
	test('a relative setting', async () => {
		const log = new MemoryLog();
		const client = new MdaClientFactory({ enginePath: 'mda', searchPath: process.env['PATH'], platform: process.platform, debug: 'off', requiredKinds: [], log }).create();
		assert.deepStrictEqual(log.lines, []);
		assert.strictEqual(await Rejection.code(client.vault.current()), 'client.invalid_path');
		assert.strictEqual(log.lines.length, 2);
		assert.deepStrictEqual([log.lines[0], /^→ config\.get \(\d+ ms\)$/.test(log.lines[1])], ['engine refused (client.invalid_path)', true]);
		client.dispose();
		assert.strictEqual(await Rejection.code(client.vault.current()), 'client.closed');
	});

	// The engine here is a script that writes down its arguments and answers the handshake with a fixed line.
	(process.platform === 'win32' ? test.skip : test)('each setting reaches its class', async () => {
		const folder = new TempFolder();
		try {
			const reply = JSON.stringify({ jsonrpc: '2.0', id: 1, result: new EngineFixtures().initializeReply() });
			const enginePath = folder.write('mda', `#!/bin/sh\necho "$@" > '${folder.root}/args'\nread line\necho '${reply}'\n`, 0o755);
			const base = { enginePath, searchPath: undefined, platform: process.platform, log: new MemoryLog() } as const;
			const missing = new MdaClientFactory({ ...base, debug: 'trace', requiredKinds: [{ type: 'Invented', dir: 'Inventions' }] }).create();
			assert.strictEqual(await Rejection.code(missing.vault.current()), 'client.incompatible');
			assert.strictEqual(fs.readFileSync(`${folder.root}/args`, 'utf8'), 'serve --debug=trace\n');
			const windows = new MdaClientFactory({ ...base, platform: 'win32', debug: 'off', requiredKinds: [] }).create();
			assert.strictEqual(await Rejection.code(windows.vault.current()), 'client.invalid_path');
			const searched = new MdaClientFactory({ ...base, enginePath: '', searchPath: folder.root, debug: 'off', requiredKinds: [{ type: 'Invented', dir: 'Inventions' }] }).create();
			assert.strictEqual(await Rejection.code(searched.vault.current()), 'client.incompatible');
			assert.strictEqual(fs.readFileSync(`${folder.root}/args`, 'utf8'), 'serve\n');
			const debugging = new MdaClientFactory({ ...base, debug: 'debug', requiredKinds: [{ type: 'Invented', dir: 'Inventions' }] }).create();
			assert.strictEqual(await Rejection.code(debugging.vault.current()), 'client.incompatible');
			assert.strictEqual(fs.readFileSync(`${folder.root}/args`, 'utf8'), 'serve --debug\n');
		} finally {
			folder.remove();
		}
	});

	// On POSIX `\bin\mda.exe` is a file name in the cwd, so the search can find it, and the spawner refuses to start it.
	(process.platform === 'win32' ? test.skip : test)('the platform reaches the search', async () => {
		const folder = new TempFolder();
		const cwd = process.cwd();
		try {
			folder.write('\\bin\\mda.exe', '', 0o755);
			process.chdir(folder.root);
			const log = new MemoryLog();
			const client = new MdaClientFactory({ enginePath: '', searchPath: '\\bin', platform: 'win32', debug: 'off', requiredKinds: [], log }).create();
			await Rejection.code(client.vault.current());
			client.dispose();
			assert.strictEqual(log.lines[0], 'engine not started (unknown)');
		} finally {
			process.chdir(cwd);
			folder.remove();
		}
	});
});
