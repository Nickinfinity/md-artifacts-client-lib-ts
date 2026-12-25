import type { VaultGateway, VaultReport } from '../contracts/vault-gateway.js';
import type { EngineClient } from '../engine/engine-client.js';
import type { EngineResult } from '../engine/ops.js';
import { ShapeGuard } from '../shape/shape-guard.js';
import { ReplyGuard, type ReplyShapes } from './reply-guard.js';
import { WireShape } from './wire-shape.js';

type VaultOp = 'config.get' | 'vault.inspect' | 'vault.select';

/**
 * Asks the engine about vaults and maps its replies to domain values.
 *
 * Pattern: Adapter
 *
 * @example
 * const vault = new EngineVaultGateway(client);
 */
export class EngineVaultGateway implements VaultGateway {
	private static readonly SHAPES: ReplyShapes<VaultOp> = {
		'config.get': EngineVaultGateway.isConfig,
		'vault.inspect': EngineVaultGateway.isInspection,
		'vault.select': EngineVaultGateway.isSelection,
	};
	private readonly engine: ReplyGuard<VaultOp>;

	/**
	 * Takes the engine.
	 *
	 * @param client - Answers the requests.
	 * @example
	 * new EngineVaultGateway(client);
	 */
	constructor(client: EngineClient) {
		this.engine = new ReplyGuard(client, EngineVaultGateway.SHAPES);
	}

	/** @inheritdoc */
	async current(): Promise<string | undefined> {
		return (await this.engine.request('config.get', {})).vault;
	}

	/** @inheritdoc */
	async inspect(path: string): Promise<VaultReport> {
		const { isObsidianVault, missingDefaults } = await this.engine.request('vault.inspect', { path });
		return { isObsidianVault, missingDefaults };
	}

	/** @inheritdoc */
	async select(path: string, options: { readonly createDefaults: boolean }): Promise<string> {
		return (await this.engine.request('vault.select', { path, createDefaults: options.createDefaults })).path;
	}

	/**
	 * Says whether a value is the reply of `config.get`.
	 *
	 * @param value - Anything.
	 * @returns `true` when every field it has is of its type.
	 * @example
	 * EngineVaultGateway.isConfig({ source: 'none' }); // true
	 */
	private static isConfig(value: unknown): value is EngineResult<'config.get'> {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['source'])
			&& WireShape.isOptional(value['vault'], ShapeGuard.isText)
			&& WireShape.isOptional(value['configDir'], ShapeGuard.isText)
			&& WireShape.isOptional(value['defaultError'], ShapeGuard.isErrorData);
	}

	/**
	 * Says whether a value is the reply of `vault.inspect`.
	 *
	 * @param value - Anything.
	 * @returns `true` when every field is of its type.
	 * @example
	 * EngineVaultGateway.isInspection({}); // false
	 */
	private static isInspection(value: unknown): value is EngineResult<'vault.inspect'> {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['path']) && ShapeGuard.isFlag(value['isObsidianVault'])
			&& ShapeGuard.isListOf(value['dirs'], EngineVaultGateway.isDir)
			&& WireShape.isTextList(value['missingDefaults']);
	}

	/**
	 * Says whether a value is one folder of an inspection.
	 *
	 * @param value - Anything.
	 * @returns `true` when it names a type, a folder and a known state.
	 * @example
	 * EngineVaultGateway.isDir({ type: 'Invented', dir: 'I', state: 'gone' }); // false
	 */
	private static isDir(value: unknown): value is EngineResult<'vault.inspect'>['dirs'][number] {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['type']) && ShapeGuard.isText(value['dir'])
			&& (value['state'] === 'present' || value['state'] === 'missing' || value['state'] === 'blocked');
	}

	/**
	 * Says whether a value is the reply of `vault.select`.
	 *
	 * @param value - Anything.
	 * @returns `true` when both fields are of their types.
	 * @example
	 * EngineVaultGateway.isSelection({ path: '/v', created: [] }); // true
	 */
	private static isSelection(value: unknown): value is EngineResult<'vault.select'> {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['path']) && WireShape.isTextList(value['created']);
	}
}
