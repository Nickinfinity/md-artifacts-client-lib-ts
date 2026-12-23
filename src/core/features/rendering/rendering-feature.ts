import type { Feature } from '../../contracts/feature.js';
import type { RequestPort } from '../../contracts/request-port.js';
import { EngineRenderGateway } from './engine-render-gateway.js';
import type { RenderGateway } from './rendering-gateway.js';

/**
 * The opt-in feature `rendering`.
 *
 * Pattern: Abstract Factory (concrete)
 *
 * @example
 * const rendering = client.use(new RenderingFeature());
 */
export class RenderingFeature implements Feature<RenderGateway> {
	/**
	 * Builds the gateway. Sends nothing.
	 *
	 * @param port - Reaches the engine of the client.
	 * @returns The gateway.
	 * @example
	 * new RenderingFeature().create(port);
	 */
	create(port: RequestPort): RenderGateway {
		return new EngineRenderGateway(port);
	}
}
