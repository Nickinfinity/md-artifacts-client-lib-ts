/**
 * The two pipes the NDJSON session speaks over.
 *
 * Pattern: DTO
 *
 * @example
 * const s: EngineStreams = { stdin: new PassThrough(), stdout: new PassThrough() };
 */
export interface EngineStreams { readonly stdin: NodeJS.WritableStream; readonly stdout: NodeJS.ReadableStream }

/**
 * A running engine, real or fake.
 *
 * Pattern: Adapter (target)
 *
 * @example
 * proc.onExit(code => log.write(`engine exited (code ${code})`));
 */
export interface EngineProcess extends EngineStreams {
	readonly stderr: NodeJS.ReadableStream;
	/**
	 * Ends the process at once. Safe to call again after it died.
	 *
	 * @example
	 * proc.kill();
	 */
	kill(): void;
	/**
	 * Registers a listener for the one death of this process. Listeners add up. Each is called once per
	 * process, even when `error` and `exit` both fire. A listener added after the death is not called:
	 * register in the same tick as `spawn`.
	 *
	 * @param handler - Receives the exit code; `null` when a signal or a spawn error ended it.
	 * @example
	 * proc.onExit(code => log.write(String(code)));
	 */
	onExit(handler: (code: number | null) => void): void;
}

/**
 * Starts an engine process.
 *
 * Pattern: Factory Method (creator)
 *
 * @example
 * const proc = spawner.spawn('/usr/local/bin/mda', ['serve']);
 */
export interface ProcessSpawner {
	/**
	 * Starts the binary with an argv array, never through a shell.
	 *
	 * @param binPath - Absolute path of `mda`.
	 * @param args - Argument vector, e.g. `['serve']`.
	 * @returns The started process; a spawn failure arrives through `onExit`, never as a throw.
	 * @example
	 * spawner.spawn('/usr/local/bin/mda', ['serve']);
	 */
	spawn(binPath: string, args: readonly string[]): EngineProcess;
}
