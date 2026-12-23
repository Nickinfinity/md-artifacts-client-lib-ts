import type { ArtifactGateway } from '../contracts/artifact-gateway.js';
import type { Feature } from '../contracts/feature.js';
import type { TypesGateway } from '../contracts/types-gateway.js';
import type { VaultGateway } from '../contracts/vault-gateway.js';
import type { EngineClient } from '../engine/engine-client.js';
import type { EngineSupervisor } from '../engine/engine-supervisor.js';
import type { TypeInfo } from '../engine/ops.js';
import { EngineArtifactGateway } from '../gateways/engine-artifact-gateway.js';
import { EngineTypesGateway } from '../gateways/engine-types-gateway.js';
import { EngineVaultGateway } from '../gateways/engine-vault-gateway.js';
import { KindCatalog, type KindRow } from '../kinds/kind-catalog.js';
import type { MdaClient } from './mda-client.js';

/**
 * The client over one engine.
 *
 * Pattern: Facade (concrete)
 *
 * @example
 * const client: MdaClient = new EngineMdaClient(new TracingEngineClient(supervisor, clock, log), supervisor);
 */
export class EngineMdaClient implements MdaClient {
	readonly vault: VaultGateway;
	readonly types: TypesGateway;
	readonly artifacts: ArtifactGateway;

	/**
	 * Takes the engine twice: requests go to its outermost decorator, its life is the supervisor's.
	 *
	 * @param requests - Answers the requests.
	 * @param engine - Knows the handshake; is restarted and ended.
	 * @example
	 * new EngineMdaClient(traced, supervisor);
	 */
	constructor(private readonly requests: EngineClient, private readonly engine: Pick<EngineSupervisor, 'info' | 'restart' | 'dispose'>) {
		this.vault = new EngineVaultGateway(requests);
		this.types = new EngineTypesGateway(requests);
		this.artifacts = new EngineArtifactGateway(requests, () => this.kinds());
	}

	/** @inheritdoc */
	async kinds(): Promise<KindCatalog> {
		// Any request starts the engine; this one needs no vault, and not even a readable configuration.
		if (this.engine.info === undefined) { await this.vault.current(); }
		return new KindCatalog((this.engine.info?.types ?? []).map(info => this.row(info)));
	}

	/** @inheritdoc */
	use<Contract>(feature: Feature<Contract>): Contract {
		return feature.create(this.requests);
	}

	/** @inheritdoc */
	restart(): void {
		this.engine.restart();
	}

	/** @inheritdoc */
	dispose(): void {
		this.engine.dispose();
	}

	/**
	 * One type of the handshake in domain words, its values not judged.
	 *
	 * @param info - The type.
	 * @returns The row.
	 * @example
	 * info.types.map(entry => this.row(entry));
	 */
	private row({ type, dir, contexts, defaultEnabled, writesFile, outputNameKey, multiBlock, language }: TypeInfo): KindRow {
		return {
			type, dir, contexts, defaultEnabled, writesFile, multiBlock,
			content: language === undefined ? 'variables' : 'code',
			...(outputNameKey === undefined ? {} : { outputNameKey }), ...(language === undefined ? {} : { language }),
		};
	}
}
