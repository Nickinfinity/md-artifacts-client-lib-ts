import type { LogSink } from '../contracts/log-sink.js';
import { PathStep, SettingStep } from '../engine/binary-locator.js';
import { EngineSupervisor } from '../engine/engine-supervisor.js';
import { HandshakeCheck, REQUIRED_PROTOCOL } from '../engine/handshake-check.js';
import { NodeExecutableProbe } from '../engine/node-executable-probe.js';
import { NodeProcessSpawner } from '../engine/node-process-spawner.js';
import { RetryPolicy } from '../engine/retry-policy.js';
import { SystemClock } from '../engine/system-clock.js';
import { TracingEngineClient } from '../engine/tracing-engine-client.js';
import { EngineMdaClient } from './engine-mda-client.js';
import type { MdaClient } from './mda-client.js';

/**
 * What a consumer says about its engine, as plain values.
 *
 * Pattern: DTO
 *
 * @example
 * const settings: MdaClientSettings = {
 * 	enginePath: '', searchPath: process.env['PATH'], platform: process.platform, debug: 'off', requiredKinds: [], log,
 * };
 */
export interface MdaClientSettings {
	/** Absolute path of the engine as the user set it; `''` searches `searchPath`. A wrong one is an error, never skipped. */
	readonly enginePath: string;
	/** The `PATH` to search. */
	readonly searchPath: string | undefined;
	readonly platform: NodeJS.Platform;
	/** What the engine writes to the log. `trace` can hold variable values and file content. */
	readonly debug: 'off' | 'debug' | 'trace';
	/** Types the engine must have, each with its folder. Without one, every request rejects with `client.incompatible`. */
	readonly requiredKinds: readonly { readonly type: string; readonly dir: string }[];
	readonly log: LogSink;
}

const DEBUG_ARGS: Readonly<Record<MdaClientSettings['debug'], readonly string[]>> = { off: [], debug: ['--debug'], trace: ['--debug=trace'] };

/**
 * Builds clients from plain settings, so that a consumer names no class of the engine.
 *
 * Pattern: Abstract Factory (concrete), Composition Root
 *
 * @example
 * const client = new MdaClientFactory(settings).create();
 */
export class MdaClientFactory {
	/**
	 * Takes the settings.
	 *
	 * @param settings - The settings.
	 * @example
	 * new MdaClientFactory(settings);
	 */
	constructor(private readonly settings: MdaClientSettings) {}

	/**
	 * Builds a client. Starts nothing and never throws: a missing engine is the error of the first request.
	 *
	 * @returns A client with an engine of its own.
	 * @example
	 * const client = factory.create();
	 */
	create(): MdaClient {
		const { enginePath, searchPath, platform, debug, requiredKinds, log } = this.settings;
		const probe = new NodeExecutableProbe(platform);
		const clock = new SystemClock();
		const supervisor = new EngineSupervisor({
			locator: new SettingStep(enginePath, platform, probe, new PathStep(searchPath, platform, probe)),
			spawner: new NodeProcessSpawner(log), args: ['serve', ...DEBUG_ARGS[debug]],
			check: new HandshakeCheck(REQUIRED_PROTOCOL, requiredKinds), retry: new RetryPolicy(clock), clock, log,
		});
		return new EngineMdaClient(new TracingEngineClient(supervisor, clock, log), supervisor);
	}
}
