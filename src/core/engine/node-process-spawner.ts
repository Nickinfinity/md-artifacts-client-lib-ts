import { spawn, type ChildProcess } from 'node:child_process';
import * as path from 'node:path';
import { PassThrough } from 'node:stream';
import type { LogSink } from '../contracts/log-sink.js';
import type { EngineProcess, ProcessSpawner } from './process.js';

/**
 * A child process seen as an engine process. A child that could not start has empty pipes and
 * dies on the next tick, so a failed start arrives the same way as any other death.
 *
 * Pattern: Adapter (concrete)
 *
 * @example
 * const proc = new NodeEngineProcess(undefined, log);
 */
class NodeEngineProcess implements EngineProcess {
	readonly stdin: NodeJS.WritableStream;
	readonly stdout: NodeJS.ReadableStream;
	readonly stderr: NodeJS.ReadableStream;
	private readonly exitHandlers: ((code: number | null) => void)[] = [];
	private dead = false;

	/**
	 * Listens to the child and its pipes; an unheard `error` would crash the extension host.
	 *
	 * @param child - The child, `undefined` when it could not start.
	 * @param log - Receives the errors.
	 * @example
	 * new NodeEngineProcess(child, log);
	 */
	constructor(private readonly child: ChildProcess | undefined, log: LogSink) {
		// `??`: a child that ran out of file handles has no pipes at all.
		this.stdin = child?.stdin ?? new PassThrough().resume();
		this.stdout = child?.stdout ?? new PassThrough();
		this.stderr = child?.stderr ?? new PassThrough();
		this.stdin.on('error', (error: NodeJS.ErrnoException) => NodeEngineProcess.report(log, 'engine stdin error', error));
		this.stdout.on('error', (error: NodeJS.ErrnoException) => NodeEngineProcess.report(log, 'engine stdout error', error));
		this.stderr.on('error', (error: NodeJS.ErrnoException) => NodeEngineProcess.report(log, 'engine stderr error', error));
		child?.on('error', (error: NodeJS.ErrnoException) => {
			NodeEngineProcess.report(log, 'engine process error', error);
			this.die(null);
		});
		child?.on('exit', code => this.die(code));
		if (child === undefined) {
			process.nextTick(() => this.die(null));
		}
	}

	/**
	 * Logs a fixed text with the error's code. Never the message: it holds paths and arguments.
	 *
	 * @param log - Receives the line.
	 * @param what - Fixed text.
	 * @param error - What was caught.
	 * @example
	 * NodeEngineProcess.report(log, 'engine stdin error', error); // 'engine stdin error (EPIPE)'
	 */
	static report(log: LogSink, what: string, error: unknown): void {
		const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'unknown';
		log.write(`${what} (${code})`);
	}

	/**
	 * @inheritdoc
	 *
	 * @example
	 * proc.kill();
	 */
	kill(): void {
		this.child?.kill('SIGKILL');
	}

	/**
	 * @inheritdoc
	 *
	 * @param handler - Receives the exit code.
	 * @example
	 * proc.onExit(code => log.write(String(code)));
	 */
	onExit(handler: (code: number | null) => void): void {
		this.exitHandlers.push(handler);
	}

	/**
	 * Tells the listeners, once: `error` and `exit` can both fire for one death.
	 *
	 * @param code - The exit code, `null` without one.
	 * @example
	 * this.die(null);
	 */
	private die(code: number | null): void {
		if (this.dead) {
			return;
		}
		this.dead = true;
		this.exitHandlers.forEach(handler => handler(code));
	}
}

/**
 * Starts `mda` from an absolute path with an argv array, never through a shell. Never throws.
 *
 * Pattern: Factory Method (concrete creator)
 *
 * @example
 * const spawner = new NodeProcessSpawner(log);
 */
export class NodeProcessSpawner implements ProcessSpawner {
	/**
	 * Takes where failures go.
	 *
	 * @param log - Receives one line per failure.
	 * @example
	 * new NodeProcessSpawner(log);
	 */
	constructor(private readonly log: LogSink) {}

	/**
	 * @inheritdoc
	 *
	 * @param binPath - Absolute path of `mda`; any other is refused.
	 * @param args - Argument vector.
	 * @returns The process; a failed start arrives through `onExit(null)`.
	 * @example
	 * spawner.spawn('/usr/local/bin/mda', ['serve']);
	 */
	spawn(binPath: string, args: readonly string[]): EngineProcess {
		return new NodeEngineProcess(this.start(binPath, args), this.log);
	}

	/**
	 * Starts the child, or logs why there is none. Node reports some failures by throwing.
	 *
	 * @param binPath - The binary.
	 * @param args - Argument vector.
	 * @returns The child, `undefined` when the path is relative or Node threw.
	 * @example
	 * this.start('mda', []); // undefined
	 */
	private start(binPath: string, args: readonly string[]): ChildProcess | undefined {
		let failure: unknown;
		try {
			// A relative path would be looked up in PATH or the cwd: binary planting.
			if (path.isAbsolute(binPath)) {
				return spawn(binPath, [...args], { stdio: 'pipe', shell: false, windowsHide: true });
			}
		} catch (error) {
			failure = error;
		}
		NodeEngineProcess.report(this.log, 'engine not started', failure);
		return undefined;
	}
}
