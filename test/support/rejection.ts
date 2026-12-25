import { EngineRequestError, type EngineErrorData } from '../../src/core/contracts/request-error.js';

/**
 * Reads how a request rejected.
 *
 * Pattern: Adapter
 *
 * @example
 * await Rejection.code(client.request('config.get', {})); // 'client.closed'
 */
export class Rejection {
	/**
	 * The code a request rejects with.
	 *
	 * @param call - The request.
	 * @returns The code, or why there is none.
	 * @example
	 * await Rejection.code(rig.call());
	 */
	static code(call: Promise<unknown>): Promise<string> {
		return call.then(() => 'resolved', (error: unknown) => error instanceof EngineRequestError ? error.data.code : 'foreign error');
	}

	/**
	 * The data a request rejects with.
	 *
	 * @param call - The request.
	 * @returns The data, or `undefined`.
	 * @example
	 * await Rejection.data(rig.call());
	 */
	static data(call: Promise<unknown>): Promise<EngineErrorData | undefined> {
		return call.then(() => undefined, (error: unknown) => error instanceof EngineRequestError ? error.data : undefined);
	}
}
