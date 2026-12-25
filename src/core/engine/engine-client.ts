import type { EngineMethod, EngineParams } from './ops.js';

/**
 * The only door to the engine.
 *
 * Pattern: Proxy (subject)
 *
 * @example
 * const reply: unknown = await client.request('config.get', {});
 */
export interface EngineClient {
	/**
	 * Sends one request.
	 *
	 * @param method - Engine method.
	 * @param params - Its params.
	 * @returns The reply, untrusted: the caller guards its shape. Rejects only with `EngineRequestError`.
	 * @example
	 * await client.request('artifact.read', { path: 'Snippets/a.md' });
	 */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown>;
}
