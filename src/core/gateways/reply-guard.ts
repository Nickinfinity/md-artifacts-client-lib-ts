import { EngineRequestError } from '../contracts/request-error.js';
import type { EngineClient } from '../engine/engine-client.js';
import type { EngineMethod, EngineParams, EngineResult } from '../engine/ops.js';

/**
 * The shape of the reply of each op an adapter sends. An op without one does not compile.
 *
 * @example
 * const shapes: ReplyShapes<'types.list'> = { 'types.list': (reply): reply is EngineResult<'types.list'> => Array.isArray(reply) };
 */
export type ReplyShapes<M extends EngineMethod> = { readonly [Op in M]: (reply: unknown) => reply is EngineResult<Op> };

/**
 * Sends the requests of one adapter and lets no reply through whose shape it does not know. Each
 * adapter holds its own table, so nothing shared loads the ops of a feature.
 *
 * Pattern: Proxy (protection)
 *
 * @example
 * const engine = new ReplyGuard(client, shapes);
 */
export class ReplyGuard<M extends EngineMethod> {
	/**
	 * Takes the engine and the shapes.
	 *
	 * @param client - Answers the requests.
	 * @param shapes - One entry per op the adapter sends.
	 * @example
	 * new ReplyGuard(client, shapes);
	 */
	constructor(private readonly client: EngineClient, private readonly shapes: ReplyShapes<M>) {}

	/**
	 * Sends one request.
	 *
	 * @param method - The op.
	 * @param params - Its params.
	 * @returns The reply, whose fields have their types.
	 * @throws {EngineRequestError} `client.protocol` for another shape; else what the client rejects with.
	 * @example
	 * const rows = await engine.request('types.list', {});
	 */
	async request<Op extends M>(method: Op, params: EngineParams<Op>): Promise<EngineResult<Op>> {
		const reply = await this.client.request(method, params);
		const accepts: ReplyShapes<M>[Op] = this.shapes[method];
		if (!accepts(reply)) { throw EngineRequestError.client('client.protocol'); }
		return reply;
	}
}
