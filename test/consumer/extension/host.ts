import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';

/**
 * Runs inside VS Code, which calls it. Leaves the file `green` beside itself, because VS Code also ends with code 0 when
 * its window is closed before this ran.
 *
 * @returns Resolves when both extensions got what a consumer needs; rejects otherwise.
 * @example
 * await run();
 */
export async function run(): Promise<void> {
	const texts: unknown = await vscode.extensions.getExtension('check.full')?.activate();
	const loaded = await vscode.extensions.getExtension<readonly string[]>('check.plain')?.activate() ?? [];
	assert.deepStrictEqual({
		language: vscode.env.language,
		texts,
		entries: loaded.filter(file => /^(?:core|vscode)\/index\.js$/.test(file)).sort(),
		unasked: loaded.filter(file => /^core\/features\/|^testing\/|^vscode\/messages\/(?!client\.js$)/.test(file)),
	}, {
		language: 'es',
		texts: ['No se encontró el ejecutable del motor.', 'Título no válido.'],
		entries: ['core/index.js', 'vscode/index.js'],
		unasked: [],
	});
	fs.writeFileSync(path.join(__dirname, 'green'), `${loaded.length} files loaded without a feature`);
}
