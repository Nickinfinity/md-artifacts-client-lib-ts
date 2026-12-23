/**
 * Sends one request by name, for the adapter inside a `Feature`. The client gives it to a feature; no
 * other code needs it.
 *
 * Pattern: Adapter (port)
 *
 * @example
 * const reply: unknown = await port.request(operation, params);
 */
export interface RequestPort {
	/**
	 * Sends one request.
	 *
	 * @param operation - Its name.
	 * @param params - Its params.
	 * @returns The reply, untrusted: the adapter guards its shape. Rejects only with `EngineRequestError`.
	 * @example
	 * await port.request(operation, {});
	 */
	request(operation: string, params: object): Promise<unknown>;
}
