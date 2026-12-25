import * as assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import type { TempFolder } from '../support/temp-folder.js';

const NAME = 'md-artifacts-client-lib-ts';

/**
 * One extension outside this repo that depends on the package as a real consumer does. Its source is in `extension/`.
 *
 * Pattern: Facade
 *
 * @example
 * const extension = new ScratchExtension(folder, 'plain', address, {}, ['client']);
 */
export class ScratchExtension {
	/** Its folder, with links resolved, as VS Code and `require.cache` name it. */
	readonly root: string;

	/**
	 * Writes the sources and the manifest.
	 *
	 * @param folder - Where the extension goes.
	 * @param name - Its name, and the source file it starts from.
	 * @param address - The git address of the package.
	 * @param devDependencies - What it has beside the package.
	 * @param texts - Names of the `l10n` files it merges into its bundle.
	 * @example
	 * new ScratchExtension(folder, 'full', address, { typescript: '^6.0.3' }, ['client', 'variables']);
	 */
	constructor(
		private readonly folder: TempFolder, readonly name: string, address: string,
		devDependencies: Readonly<Record<string, string>>, private readonly texts: readonly string[],
	) {
		folder.write(`${name}/package.json`, JSON.stringify({
			name, publisher: 'check', version: '0.0.0', private: true, engines: { vscode: '^1.117.0' },
			main: `./${name}.js`, l10n: './l10n', activationEvents: [], dependencies: { [NAME]: address }, devDependencies,
		}));
		folder.write(`${name}/tsconfig.json`, JSON.stringify({
			compilerOptions: { module: 'Node16', target: 'ES2022', lib: ['ES2022'], strict: true, types: ['node', 'vscode'], typeRoots: [path.resolve('node_modules/@types')] },
		}));
		for (const source of [`${name}.ts`, 'host.ts']) {
			folder.write(`${name}/${source}`, fs.readFileSync(path.join('test/consumer/extension', source), 'utf8'));
		}
		this.root = fs.realpathSync(path.join(folder.root, name));
	}

	/**
	 * Installs with pnpm: refused first, then allowed under the key that pnpm asks for. Merges the Spanish texts.
	 *
	 * @returns That key, and the version of the installed package.
	 * @example
	 * const { key } = extension.install();
	 */
	install(): { readonly key: string; readonly version: string } {
		const refused = spawnSync('pnpm', ['install'], { cwd: this.root, encoding: 'utf8' });
		const output = refused.stdout + refused.stderr;
		const key = new RegExp(`"(${NAME}@[^"]+)": true`).exec(output)?.[1];
		assert.ok(key !== undefined, `pnpm named no key:\n${output}`);
		this.folder.write(`${this.name}/pnpm-workspace.yaml`, `allowBuilds:\n  "${key}": true\n`);
		execFileSync('pnpm', ['install'], { cwd: this.root, stdio: 'inherit' });

		const require = createRequire(path.join(this.root, 'package.json'));
		const bundle = Object.assign({}, ...this.texts.map(name => require(`${NAME}/l10n/${name}.es.json`) as object)) as object;
		this.folder.write(`${this.name}/l10n/bundle.l10n.es.json`, JSON.stringify(bundle));
		const manifest = path.join(this.root, 'node_modules', NAME, 'package.json');
		return { key, version: (JSON.parse(fs.readFileSync(manifest, 'utf8')) as { version: string }).version };
	}

	/**
	 * Compiles the extension against the declarations that were installed.
	 *
	 * @example
	 * extension.compile();
	 */
	compile(): void {
		execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', this.root], { stdio: 'inherit' });
	}

	/**
	 * Loads one entry point on plain Node, from inside the extension.
	 *
	 * @param entry - Its name after the package.
	 * @example
	 * extension.requires('testing');
	 */
	requires(entry: string): void {
		execFileSync(process.execPath, ['-e', `require('${NAME}/${entry}')`], { cwd: this.root, stdio: 'inherit' });
	}
}
