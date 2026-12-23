import type { ArtifactGateway } from '../contracts/artifact-gateway.js';
import type { Feature } from '../contracts/feature.js';
import type { TypesGateway } from '../contracts/types-gateway.js';
import type { VaultGateway } from '../contracts/vault-gateway.js';
import type { KindCatalog } from '../kinds/kind-catalog.js';

/**
 * All a consumer holds. The engine starts with the first request and is started again after a crash.
 * Only this package implements it; it gains members.
 *
 * Pattern: Facade
 *
 * @example
 * const client: MdaClient = new MdaClientFactory(settings).create();
 */
export interface MdaClient {
	readonly vault: VaultGateway;
	readonly types: TypesGateway;
	readonly artifacts: ArtifactGateway;

	/**
	 * The facts of every artifact type, as the engine last told them. Starts the engine when it never
	 * ran; after that it answers without one.
	 *
	 * @returns The catalog.
	 * @throws {EngineRequestError} Rejects with a `client.*` code when the engine does not start, and
	 * with `client.protocol` when it lists a type twice.
	 * @example
	 * const kinds = await client.kinds();
	 */
	kinds(): Promise<KindCatalog>;

	/**
	 * Adds one opt-in contract. Sends nothing.
	 *
	 * @param feature - Builds the contract.
	 * @returns The contract, on the engine of this client.
	 * @example
	 * const variables = client.use(new VariablesFeature());
	 */
	use<Contract>(feature: Feature<Contract>): Contract;

	/**
	 * Ends the engine and forgets its failures; the next request finds and starts one again. A request
	 * already sent rejects with `client.closed`, although a write among them may still finish. Does
	 * nothing after `dispose`. Never throws.
	 *
	 * @example
	 * client.restart();
	 */
	restart(): void;

	/**
	 * Ends the engine for good: every request then rejects with `client.closed`. Never throws.
	 *
	 * @example
	 * client.dispose();
	 */
	dispose(): void;
}
