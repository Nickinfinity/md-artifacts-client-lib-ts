import type { Feature } from '../../contracts/feature.js';
import type { RequestPort } from '../../contracts/request-port.js';
import { EngineVariablesGateway } from './engine-variables-gateway.js';
import type { VariablesGateway } from './variables-gateway.js';

/**
 * Adds the variables contract to a client: `client.use(new VariablesFeature())`.
 *
 * Pattern: Abstract Factory (concrete)
 *
 * @example
 * const variables = client.use(new VariablesFeature());
 */
export class VariablesFeature implements Feature<VariablesGateway> {
	/** @inheritdoc */
	create(port: RequestPort): VariablesGateway {
		return new EngineVariablesGateway(port);
	}
}
