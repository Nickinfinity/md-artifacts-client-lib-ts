import { EngineRequestError, type EngineErrorData } from '../contracts/request-error.js';
import {
	ClosedState, DeadState, RestartingState, StartingState, StoppedState,
	type EngineContext, type EngineState, type SupervisorParts,
} from './engine-states.js';
import { LineSplitter } from './line-splitter.js';
import type { EngineMethod, EngineParams, InitializeResult } from './ops.js';
import type { EngineProcess } from './process.js';

/**
 * Longest unfinished stderr line kept, in characters.
 *
 * @example
 * splitter.pending <= MAX_STDERR_CHARS;
 */
export const MAX_STDERR_CHARS = 65_536;

/**
 * Owns the engine process: spawn, handshake, kill, bounded restart. It makes every change of state.
 * Its own log lines hold `client.*` codes only, never a path or a code of the engine.
 *
 * Pattern: Proxy (real subject), State (context)
 *
 * @example
 * const engine = new EngineSupervisor(parts);
 * await engine.request('config.get', {});
 */
export class EngineSupervisor implements EngineContext {
	private state: EngineState = new StoppedState(this);
	private lastInfo: InitializeResult | undefined;

	/**
	 * Takes the collaborators; spawns nothing yet.
	 *
	 * @param parts - What it works with.
	 * @example
	 * new EngineSupervisor(parts);
	 */
	constructor(readonly parts: SupervisorParts) {}

	/**
	 * The last accepted handshake; it outlives its engine.
	 *
	 * @returns `undefined` before the first one.
	 * @example
	 * engine.info?.types;
	 */
	get info(): InitializeResult | undefined {
		return this.lastInfo;
	}

	/** @inheritdoc */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		return this.state.request(method, params);
	}

	/**
	 * Forgets the failures and the final error; the next request spawns afresh. Does nothing after
	 * `dispose()`.
	 *
	 * @example
	 * engine.restart();
	 */
	restart(): void {
		if (this.state instanceof ClosedState) { return; }
		this.parts.retry.reset();
		this.replace(new StoppedState(this));
	}

	/**
	 * Ends the engine for good; every request then rejects `client.closed`.
	 *
	 * @example
	 * engine.dispose();
	 */
	dispose(): void {
		this.replace(new ClosedState());
	}

	/** @inheritdoc */
	start(from: EngineState): void {
		if (from !== this.state) { return; }
		const found = this.parts.locator.locate();
		if (found.kind !== 'found') {
			this.die(from, found.kind === 'not-found'
				? EngineRequestError.client('client.not_found')
				: EngineRequestError.client('client.invalid_path', { path: found.path }));
			return;
		}
		const process = this.parts.spawner.spawn(found.path, this.parts.args);
		this.readStderr(process.stderr);
		this.state = new StartingState(this, process);
	}

	/** @inheritdoc */
	ready(from: EngineState, ready: EngineState, info: InitializeResult): void {
		if (from !== this.state) { return; }
		this.state = ready;
		this.lastInfo = info;
		this.parts.log.write(`engine ${info.engine}, protocol ${info.protocol}`);
	}

	/** @inheritdoc */
	fail(from: EngineState, process: EngineProcess, cause: EngineErrorData): boolean {
		if (from !== this.state) { return false; }
		const { retry, log } = this.parts;
		retry.recordFailure();
		// The state comes first: a kill may report the exit before it returns.
		this.state = retry.next() === 'stop'
			? new DeadState(EngineRequestError.client('client.unavailable'))
			: new RestartingState(this);
		process.kill();
		log.write(`engine failed (${cause.code})`);
		return true;
	}

	/** @inheritdoc */
	die(from: EngineState, error: EngineRequestError, process?: EngineProcess): void {
		if (from !== this.state) { return; }
		this.state = new DeadState(error);
		process?.kill();
		this.parts.log.write(`engine refused (${error.data.code})`);
	}

	/**
	 * Changes state from outside and ends what the old one held.
	 *
	 * @param next - The new state.
	 * @example
	 * this.replace(new ClosedState());
	 */
	private replace(next: EngineState): void {
		const old = this.state;
		this.state = next;
		old.leave();
	}

	/**
	 * Logs the stderr of one process by line. It is always read: a full pipe blocks the engine.
	 *
	 * @param stderr - The pipe.
	 * @example
	 * this.readStderr(process.stderr);
	 */
	private readStderr(stderr: NodeJS.ReadableStream): void {
		let splitter = new LineSplitter();
		stderr.setEncoding('utf8');
		stderr.on('data', (chunk: string) => {
			for (const line of splitter.push(chunk)) { this.parts.log.write(`mda: ${line}`); }
			if (splitter.pending > MAX_STDERR_CHARS) {
				splitter = new LineSplitter();
				this.parts.log.write('engine stderr line too long, dropped');
			}
		});
	}
}
