import type { EngineMethod, EngineParams, EngineResult } from './ops.js';

/**
 * The only door to the engine.
 *
 * Pattern: Proxy (subject)
 *
 * @example
 * const cfg = await client.request('config.get', {});
 */
export interface EngineClient {
	/**
	 * Sends one request.
	 *
	 * @param method - Engine method.
	 * @param params - Its params.
	 * @returns The result; rejects only with `EngineRequestError`.
	 * @example
	 * await client.request('artifact.read', { path: 'Snippets/a.md' });
	 */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<EngineResult<M>>;
}
