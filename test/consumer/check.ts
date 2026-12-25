/**
 * The consumer check: installs a commit or a tag of this package from git into two scratch extensions and
 * runs them in one VS Code, in Spanish. Needs the network and `pnpm`, and opens a window; not part of the gate.
 * `AGENTS.md` has the command. Run it with your own `HOME`: under another one macOS finds no login keychain, and
 * VS Code stops at a dialog.
 */
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import { runTests } from '@vscode/test-electron';
import { TempFolder } from '../support/temp-folder.js';
import { ScratchExtension } from './scratch-extension.js';

/**
 * Checks what one git address gives a consumer.
 *
 * Pattern: Facade
 *
 * @example
 * await new ConsumerCheck('git+https://github.com/…#v0.1.0').run();
 */
class ConsumerCheck {
	/**
	 * Takes the address.
	 *
	 * @param address - The dependency as a consumer writes it, ending in `#<commit or tag>`.
	 * @example
	 * new ConsumerCheck(address);
	 */
	constructor(private readonly address: string) {}

	/**
	 * Installs, compiles and runs both extensions, and prints the key for `allowBuilds`.
	 *
	 * @returns Resolves when everything holds; rejects at the first thing that does not.
	 * @example
	 * await check.run();
	 */
	async run(): Promise<void> {
		const folder = new TempFolder();
		try {
			const full = new ScratchExtension(folder, 'full', this.address, { typescript: '^6.0.3' }, ['client', 'variables']);
			const plain = new ScratchExtension(folder, 'plain', this.address, {}, ['client']);
			for (const extension of [full, plain]) {
				const { key, version } = extension.install();
				console.log(`${extension.name}: version ${version}, allowBuilds key:\n  "${key}": true`);
				const tag = /#v(\d.*)$/.exec(this.address)?.[1];
				if (tag !== undefined) { assert.strictEqual(version, tag, 'the version of the package is not the one of the tag'); }
				extension.compile();
			}
			full.requires('testing');
			await runTests({
				extensionDevelopmentPath: [full.root, plain.root],
				extensionTestsPath: `${full.root}/host.js`,
				launchArgs: ['--locale=es', `--user-data-dir=${this.spanishProfile(folder)}`, `--extensions-dir=${folder.root}/e`],
			});
			const green = `${full.root}/green`;
			assert.ok(fs.existsSync(green), 'VS Code closed before the check ran in it');
			console.log(`consumer check: green, ${fs.readFileSync(green, 'utf8')}`);
		} finally {
			folder.remove();
		}
	}

	/**
	 * Makes a profile that VS Code opens in Spanish. `--locale` alone does nothing: without a language pack VS Code
	 * falls back to English and loads no bundle of an extension. This one is empty, so only the menus stay English.
	 *
	 * @param folder - Where to put it.
	 * @returns The folder for `--user-data-dir`. VS Code overwrites the file in it, so it serves one run.
	 * @example
	 * this.spanishProfile(folder);
	 */
	private spanishProfile(folder: TempFolder): string {
		const pack = folder.write('pack.json', JSON.stringify({ version: '1.0.0', contents: {} }));
		folder.write('u/languagepacks.json', JSON.stringify({ es: { hash: 'check', extensions: [], translations: { vscode: pack } } }));
		return `${folder.root}/u`;
	}
}

const address = process.argv[2];
assert.ok(address?.includes('#'), 'give the git address with its #commit or #tag');
new ConsumerCheck(address).run().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});
