import type { LogSink } from '../contracts/log-sink.js';
import type { Clock } from './clock.js';
import type { EngineClient } from './engine-client.js';
import type { EngineMethod, EngineParams } from './ops.js';

/**
 * Logs each request's method and duration around another client.
 *
 * Pattern: Decorator
 *
 * @example
 * const traced: EngineClient = new TracingEngineClient(supervisor, clock, log);
 */
export class TracingEngineClient implements EngineClient {
	/**
	 * Takes the client to trace.
	 *
	 * @param inner - Answers the requests.
	 * @param clock - Times them.
	 * @param log - Receives one line per settled request.
	 * @example
	 * new TracingEngineClient(supervisor, clock, log);
	 */
	constructor(
		private readonly inner: EngineClient,
		private readonly clock: Pick<Clock, 'now'>,
		private readonly log: LogSink,
	) {}

	/**
	 * Passes the request on and logs `→ <method> (<n> ms)` when it settles. The line never holds a
	 * param, a reply or an error code, because the engine sends that code.
	 *
	 * @param method - Engine method.
	 * @param params - Its params.
	 * @returns The inner reply. Rejects with the inner error, unchanged.
	 * @example
	 * await traced.request('artifact.read', { path: 'Snippets/a.md' });
	 */
	async request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		const started = this.clock.now();
		try {
			return await this.inner.request(method, params);
		} finally {
			this.log.write(`→ ${method} (${this.clock.now() - started} ms)`);
		}
	}
}
