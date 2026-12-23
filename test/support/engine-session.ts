import * as fs from 'node:fs';
import * as path from 'node:path';
import type { EngineClient } from '../../src/core/engine/engine-client.js';
import { EngineSupervisor } from '../../src/core/engine/engine-supervisor.js';
import { HandshakeCheck, REQUIRED_PROTOCOL } from '../../src/core/engine/handshake-check.js';
import { NodeExecutableProbe } from '../../src/core/engine/node-executable-probe.js';
import { NodeProcessSpawner } from '../../src/core/engine/node-process-spawner.js';
import { RetryPolicy } from '../../src/core/engine/retry-policy.js';
import { SystemClock } from '../../src/core/engine/system-clock.js';
import { MemoryLog } from './memory-log.js';
import { TempFolder } from './temp-folder.js';

/** Where an engine looks for its own configuration; the first one wins over the others. */
const CONFIG = ['MDA_CONFIG_DIR', 'HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE'];

/**
 * The real engine on an empty vault, cut off from the configuration of the user. While it is open the
 * environment of this process points into its folder.
 *
 * Pattern: Facade
 *
 * @example
 * suiteSetup(function () { session = EngineSession.open(this); });
 */
export class EngineSession {
	/** Absolute path of an empty vault that is not selected yet. */
	readonly vault: string;
	readonly log = new MemoryLog();
	private readonly folder = new TempFolder();
	private readonly before = new Map<string, string | undefined>();
	private supervisor: EngineSupervisor | undefined;

	/**
	 * Points the environment into a new folder.
	 *
	 * @param binary - Absolute path of the engine.
	 * @example
	 * new EngineSession('/opt/mda');
	 */
	private constructor(readonly binary: string) {
		this.vault = path.join(this.folder.root, 'vault');
		fs.mkdirSync(path.join(this.vault, '.obsidian'), { recursive: true });
		CONFIG.forEach(name => this.set(name, path.join(this.folder.root, 'home', name)));
		this.set('MDA_LOG', undefined);
	}

	/**
	 * Opens a session with the engine of `MDA_BIN`. Without one it skips the suite and says so; a path
	 * that is not an executable file throws.
	 *
	 * @param context - The hook or test that asks.
	 * @param context.skip - Skips it by throwing.
	 * @returns The session; end it with `close`.
	 * @example
	 * session = EngineSession.open(this);
	 */
	static open(context: { skip(): never }): EngineSession {
		const binary = process.env['MDA_BIN'];
		if (binary === undefined || binary === '') {
			console.warn('SKIPPED: MDA_BIN is not set, so nothing ran against the real engine');
			return context.skip();
		}
		if (!path.isAbsolute(binary) || !new NodeExecutableProbe().isExecutable(binary)) {
			throw new Error(`MDA_BIN is not an executable file: ${binary}`);
		}
		return new EngineSession(binary);
	}

	/**
	 * A client for the test of one adapter, started by its first request.
	 *
	 * @returns The same one on every call.
	 * @example
	 * const vault = new EngineVaultGateway(session.engine);
	 */
	get engine(): EngineClient {
		const clock = new SystemClock();
		this.supervisor ??= new EngineSupervisor({
			locator: { locate: () => ({ kind: 'found', path: this.binary }) },
			spawner: new NodeProcessSpawner(this.log), args: ['serve'], check: new HandshakeCheck(REQUIRED_PROTOCOL, []),
			retry: new RetryPolicy(clock), clock, log: this.log,
		});
		return this.supervisor;
	}

	/**
	 * Selects the vault with its default folders.
	 *
	 * @returns Nothing.
	 * @example
	 * await session.selectVault();
	 */
	async selectVault(): Promise<void> {
		await this.engine.request('vault.select', { path: this.vault, createDefaults: true });
	}

	/**
	 * Ends the engine, restores the environment and removes the folder.
	 *
	 * @example
	 * suiteTeardown(() => session?.close());
	 */
	close(): void {
		this.supervisor?.dispose();
		this.before.forEach((value, name) => this.assign(name, value));
		this.folder.remove();
	}

	/**
	 * Changes a variable and remembers its value.
	 *
	 * @param name - The variable.
	 * @param value - Its value; `undefined` removes it.
	 * @example
	 * this.set('HOME', '/tmp/home');
	 */
	private set(name: string, value: string | undefined): void {
		this.before.set(name, process.env[name]);
		this.assign(name, value);
	}

	/**
	 * Changes a variable.
	 *
	 * @param name - The variable.
	 * @param value - Its value; `undefined` removes it.
	 * @example
	 * this.assign('HOME', undefined);
	 */
	private assign(name: string, value: string | undefined): void {
		if (value === undefined) { delete process.env[name]; } else { process.env[name] = value; }
	}
}
