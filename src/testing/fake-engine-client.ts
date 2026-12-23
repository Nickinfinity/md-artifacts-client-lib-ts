import { EngineRequestError } from '../core/contracts/request-error.js';
import type { EngineClient } from '../core/engine/engine-client.js';
import type { EngineMethod, EngineParams } from '../core/engine/ops.js';

/**
 * In-process stand-in for the engine, one level above `FakeEngineProcess`: no stream, no handshake.
 * A request gets the reply set for its op; one without a reply rejects `op.unknown`.
 *
 * Pattern: Proxy (test double)
 *
 * @example
 * const engine = new FakeEngineClient().on('config.get', { source: 'none' });
 */
export class FakeEngineClient implements EngineClient {
	private readonly replies = new Map<string, unknown>();
	private readonly requests: { readonly method: string; readonly params: unknown }[] = [];

	/**
	 * Every request so far. The params went through JSON, so a key set to `undefined` is missing here
	 * as it is on the wire.
	 *
	 * @returns The requests in order.
	 * @example
	 * assert.deepStrictEqual(engine.received, [{ method: 'config.get', params: {} }]);
	 */
	get received(): readonly { readonly method: string; readonly params: unknown }[] {
		return this.requests;
	}

	/**
	 * Sets the reply of one op; an `EngineRequestError` rejects.
	 *
	 * @param method - The op.
	 * @param reply - The reply, of any shape.
	 * @returns This fake.
	 * @example
	 * engine.on('types.list', [{ wrong: true }]);
	 */
	on(method: EngineMethod, reply: unknown): this {
		this.replies.set(method, reply);
		return this;
	}

	/** @inheritdoc */
	async request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		this.requests.push({ method, params: JSON.parse(JSON.stringify(params)) as unknown });
		const reply = this.replies.has(method) ? this.replies.get(method) : new EngineRequestError({ code: 'op.unknown', params: { name: method } });
		if (reply instanceof EngineRequestError) { throw reply; }
		return reply;
	}
}
