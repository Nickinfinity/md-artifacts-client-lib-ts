import type { Feature } from '../../contracts/feature.js';
import type { RequestPort } from '../../contracts/request-port.js';
import { EngineIndexGateway } from './engine-index-gateway.js';
import type { IndexGateway } from './indexes-gateway.js';

/**
 * The opt-in index planning.
 *
 * Pattern: Abstract Factory (concrete)
 *
 * @example
 * const indexes = client.use(new IndexFeature());
 */
export class IndexFeature implements Feature<IndexGateway> {
	/** @inheritdoc */
	create(port: RequestPort): IndexGateway {
		return new EngineIndexGateway(port);
	}
}
