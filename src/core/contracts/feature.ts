import type { RequestPort } from './request-port.js';

/**
 * Builds one opt-in contract. A consumer imports the feature it wants, so one it does not import is
 * never loaded.
 *
 * Pattern: Abstract Factory
 *
 * @example
 * const extra = client.use(feature);
 */
export interface Feature<Contract> {
	/**
	 * Builds the contract. Sends nothing.
	 *
	 * @param port - Reaches the engine of the client.
	 * @returns The contract.
	 * @example
	 * feature.create(port);
	 */
	create(port: RequestPort): Contract;
}
