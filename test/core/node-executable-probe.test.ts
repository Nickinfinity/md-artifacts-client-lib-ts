import * as assert from 'node:assert';
import { NodeExecutableProbe } from '../../src/core/engine/node-executable-probe.js';
import { TempFolder } from '../support/temp-folder.js';

suite('NodeExecutableProbe', () => {
	let folder: TempFolder;
	setup(() => { folder = new TempFolder(); });
	teardown(() => folder.remove());

	test('a file with the X bit is executable', () => {
		assert.strictEqual(new NodeExecutableProbe().isExecutable(folder.write('mda', '', 0o755)), true);
	});

	test('a plain file, a folder, a missing path and a NUL are not', function () {
		const probe = new NodeExecutableProbe();
		if (process.platform !== 'win32') {
			assert.strictEqual(probe.isExecutable(folder.write('plain', '', 0o644)), false);
		}
		assert.strictEqual(probe.isExecutable(folder.root), false);
		assert.strictEqual(probe.isExecutable(`${folder.root}/missing`), false);
		assert.strictEqual(probe.isExecutable(`${folder.root}/a\0b`), false);
	});

	test('win32 takes .exe only, in any case', () => {
		const probe = new NodeExecutableProbe('win32');
		for (const name of ['mda.exe', 'UP.EXE']) {
			assert.strictEqual(probe.isExecutable(folder.write(name, '', 0o644)), true, name);
		}
		for (const name of ['mda.cmd', 'mda.BAT', 'mda.bat.', 'mda.cmd ', 'mda']) {
			assert.strictEqual(probe.isExecutable(folder.write(name, '', 0o755)), false, name);
		}
		folder.write('dir.exe/inner');
		assert.strictEqual(probe.isExecutable(`${folder.root}/dir.exe`), false);
	});
});
