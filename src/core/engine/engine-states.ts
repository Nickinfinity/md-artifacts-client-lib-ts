import type { LogSink } from '../contracts/log-sink.js';
import { EngineRequestError, type EngineErrorData } from '../contracts/request-error.js';
import type { BinaryLocator } from './binary-locator.js';
import type { Clock } from './clock.js';
import type { EngineClient } from './engine-client.js';
import type { HandshakeCheck } from './handshake-check.js';
import { NdjsonSession } from './ndjson-session.js';
import type { EngineMethod, EngineParams, InitializeResult } from './ops.js';
import type { EngineProcess, ProcessSpawner } from './process.js';
import type { RetryPolicy } from './retry-policy.js';

/**
 * The collaborators of the supervisor.
 *
 * Pattern: DTO
 *
 * @example
 * new EngineSupervisor({ locator, spawner, args: ['serve'], check, retry, clock, log });
 */
export interface SupervisorParts {
	readonly locator: BinaryLocator;
	readonly spawner: ProcessSpawner;
	/** `'serve'` included. */
	readonly args: readonly string[];
	readonly check: HandshakeCheck;
	readonly retry: RetryPolicy;
	readonly clock: Clock;
	readonly log: LogSink;
	/** Per request; the session's default when absent. */
	readonly timeoutMs?: number;
}

/**
 * What a request does in the current phase of the engine.
 *
 * Pattern: State
 *
 * @example
 * const state: EngineState = new ClosedState();
 */
export interface EngineState extends EngineClient {
	/**
	 * Ends what this phase holds; called right after `restart()` or `dispose()` replaced it.
	 *
	 * @example
	 * old.leave();
	 */
	leave(): void;
}

/**
 * What a state may ask of the supervisor. Each change does nothing when `from` is not current.
 *
 * Pattern: State (context)
 *
 * @example
 * context.start(this);
 */
export interface EngineContext extends EngineClient {
	readonly parts: SupervisorParts;
	/**
	 * Locates and spawns the engine, or dies when there is no binary.
	 *
	 * @param from - The state that asks.
	 * @example
	 * context.start(this);
	 */
	start(from: EngineState): void;
	/**
	 * Takes an accepted handshake.
	 *
	 * @param from - The state that asks.
	 * @param ready - The next state.
	 * @param info - The reply of the handshake.
	 * @example
	 * context.ready(this, readyState, info);
	 */
	ready(from: EngineState, ready: EngineState, info: InitializeResult): void;
	/**
	 * Counts one death, kills the process and backs off or gives up.
	 *
	 * @param from - The state that asks.
	 * @param process - The dead or broken engine.
	 * @param cause - Why.
	 * @returns `false` when `from` was not current.
	 * @example
	 * context.fail(this, process, { code: 'client.exited', params: {} });
	 */
	fail(from: EngineState, process: EngineProcess, cause: EngineErrorData): boolean;
	/**
	 * Ends for good, until `restart()`.
	 *
	 * @param from - The state that asks.
	 * @param error - What every request gets.
	 * @param process - Killed when there is one.
	 * @example
	 * context.die(this, EngineRequestError.client('client.not_found'));
	 */
	die(from: EngineState, error: EngineRequestError, process?: EngineProcess): void;
}

/**
 * No process: a request starts one.
 *
 * Pattern: State (concrete)
 *
 * @example
 * new StoppedState(context).request('config.get', {});
 */
export class StoppedState implements EngineState {
	/**
	 * Takes the supervisor.
	 *
	 * @param context - Who changes state.
	 * @example
	 * new StoppedState(context);
	 */
	constructor(private readonly context: EngineContext) {}

	/** @inheritdoc */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		this.context.start(this);
		return this.context.request(method, params);
	}

	/** @inheritdoc */
	leave(): void { /* holds nothing */ }
}

/**
 * Requests wait, unsent, then follow the supervisor to its next state, or reject. It keeps
 * callbacks, not a promise, so they run in the tick of the change.
 *
 * Pattern: Template Method, State
 *
 * @example
 * class RestartingState extends WaitingState {}
 */
abstract class WaitingState implements EngineState {
	private waiting: ((error?: EngineRequestError) => void)[] = [];

	/**
	 * Takes the supervisor.
	 *
	 * @param context - Who changes state.
	 * @example
	 * super(context);
	 */
	constructor(protected readonly context: EngineContext) {}

	/** @inheritdoc */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		return new Promise((resolve, reject) => {
			this.waiting.push((error?: EngineRequestError): void => {
				if (error) {
					reject(error);
				} else {
					resolve(this.context.request(method, params));
				}
			});
		});
	}

	/** @inheritdoc */
	leave(): void {
		this.release();
	}

	/**
	 * Runs what waits, now and in call order.
	 *
	 * @param error - Rejects them; without it they ask the supervisor again.
	 * @example
	 * this.release();
	 */
	protected release(error?: EngineRequestError): void {
		const waiting = this.waiting;
		this.waiting = [];
		for (const run of waiting) { run(error); }
	}
}

/**
 * Requests wait for the handshake of one process. Every way out of it kills the process, except
 * the one to Ready.
 *
 * Pattern: State (concrete)
 *
 * @example
 * new StartingState(context, spawner.spawn('/usr/bin/mda', ['serve']));
 */
export class StartingState extends WaitingState {
	private readonly session: NdjsonSession;

	/**
	 * Builds the session, listens for the death and sends the handshake, all in the tick of `spawn`.
	 *
	 * @param context - Who changes state.
	 * @param process - The engine just spawned.
	 * @example
	 * new StartingState(context, process);
	 */
	constructor(context: EngineContext, private readonly process: EngineProcess) {
		super(context);
		const { check, log, timeoutMs } = context.parts;
		this.session = new NdjsonSession(process, log, timeoutMs);
		this.session.onFatal(cause => this.lost(cause));
		process.onExit(code => {
			log.write(`engine exited (code ${code})`);
			this.lost({ code: 'client.exited', params: {} });
		});
		this.session.initialize(check.protocol).then(
			reply => this.judge(reply),
			(error: unknown) => this.refuse(check.refusal(error)),
		);
	}

	/** @inheritdoc */
	override leave(): void {
		this.session.close();
		this.process.kill();
		super.leave();
	}

	/**
	 * The process died in the handshake. Ignored once this state was left.
	 *
	 * @param cause - Why.
	 * @example
	 * this.lost({ code: 'client.exited', params: {} });
	 */
	private lost(cause: EngineErrorData): void {
		if (!this.context.fail(this, this.process, cause)) { return; }
		// A process that never started does not end its stdout, and the handshake timer would run on.
		this.session.close();
		this.release(new EngineRequestError(cause));
	}

	/**
	 * Moves to Ready, or refuses the reply.
	 *
	 * @param reply - The `result` of `initialize`, untrusted.
	 * @example
	 * this.judge(reply);
	 */
	private judge(reply: unknown): void {
		let info: InitializeResult;
		try {
			info = this.context.parts.check.accept(reply);
		} catch (error) {
			this.refuse(error instanceof EngineRequestError ? error : EngineRequestError.client('client.protocol'));
			return;
		}
		this.context.ready(this, new ReadyState(this.context, this.process, this.session), info);
		this.release();
	}

	/**
	 * Ends for good: an engine that is refused once is refused again.
	 *
	 * @param error - The client's own code.
	 * @example
	 * this.refuse(EngineRequestError.client('client.protocol'));
	 */
	private refuse(error: EngineRequestError): void {
		this.context.die(this, error, this.process);
		this.session.close();
		this.release();
	}
}

/**
 * Requests go to the session. Its `onFatal` alone reports a death: `stdout` ends after the last
 * reply, the exit does not.
 *
 * ponytail: an engine that hangs here survives `dispose()` and `restart()`, which only end its
 * stdin (D-40); one that closes only its stdin is noticed by the request timeout.
 *
 * Pattern: State (concrete)
 *
 * @example
 * new ReadyState(context, process, session);
 */
export class ReadyState implements EngineState {
	/**
	 * Listens for the death of the session.
	 *
	 * @param context - Who changes state.
	 * @param process - The engine.
	 * @param session - Its handshaken session.
	 * @example
	 * new ReadyState(context, process, session);
	 */
	constructor(context: EngineContext, process: EngineProcess, private readonly session: NdjsonSession) {
		session.onFatal(cause => context.fail(this, process, cause));
	}

	/** @inheritdoc */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		return this.session.request(method, params);
	}

	/** @inheritdoc */
	leave(): void {
		this.session.close();
	}
}

/**
 * The first request waits the backoff, then starts; later ones share that wait. A crash alone
 * starts nothing.
 *
 * ponytail: `Clock.sleep` cannot be cancelled, so its timer runs on after `leave()`; its `start`
 * is then ignored.
 *
 * Pattern: State (concrete)
 *
 * @example
 * new RestartingState(context);
 */
export class RestartingState extends WaitingState {
	private backoff: Promise<void> | undefined;

	/** @inheritdoc */
	override request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		const reply = super.request(method, params);
		this.backoff ??= this.wait();
		return reply;
	}

	/**
	 * Sleeps as long as the failures ask, then starts.
	 *
	 * @returns When the start was asked for.
	 * @example
	 * this.backoff ??= this.wait();
	 */
	private async wait(): Promise<void> {
		const { clock, retry } = this.context.parts;
		const delay = retry.next();
		// `'stop'` cannot occur here: failures only expire.
		await clock.sleep(delay === 'stop' ? 0 : delay);
		this.context.start(this);
		this.release();
	}
}

/**
 * Every request rejects with the final error, until `restart()`.
 *
 * Pattern: State (concrete)
 *
 * @example
 * new DeadState(EngineRequestError.client('client.unavailable'));
 */
export class DeadState implements EngineState {
	/**
	 * Takes the final error.
	 *
	 * @param error - What every request gets.
	 * @example
	 * new DeadState(error);
	 */
	constructor(private readonly error: EngineRequestError) {}

	/** @inheritdoc */
	request(): Promise<unknown> {
		return Promise.reject(this.error);
	}

	/** @inheritdoc */
	leave(): void { /* holds nothing */ }
}

/**
 * Disposed: every request rejects with `client.closed`, for good.
 *
 * Pattern: State (concrete)
 *
 * @example
 * new ClosedState().request();
 */
export class ClosedState implements EngineState {
	/** @inheritdoc */
	request(): Promise<unknown> {
		return Promise.reject(EngineRequestError.client('client.closed'));
	}

	/** @inheritdoc */
	leave(): void { /* holds nothing */ }
}
