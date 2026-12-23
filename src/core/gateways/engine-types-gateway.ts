import type { TypesGateway, TypeStatus } from '../contracts/types-gateway.js';
import type { EngineClient } from '../engine/engine-client.js';
import type { EngineResult } from '../engine/ops.js';
import { ShapeGuard } from '../shape/shape-guard.js';
import { ReplyGuard, type ReplyShapes } from './reply-guard.js';

type TypesOp = 'types.list' | 'types.set_enabled';

/**
 * Asks the engine which types a vault uses and maps its replies to domain values.
 *
 * Pattern: Adapter
 *
 * @example
 * const types = new EngineTypesGateway(client);
 */
export class EngineTypesGateway implements TypesGateway {
	private static readonly SHAPES: ReplyShapes<TypesOp> = {
		'types.list': EngineTypesGateway.isRows,
		'types.set_enabled': EngineTypesGateway.isChange,
	};
	private readonly engine: ReplyGuard<TypesOp>;

	/**
	 * Takes the engine.
	 *
	 * @param client - Answers the requests.
	 * @example
	 * new EngineTypesGateway(client);
	 */
	constructor(client: EngineClient) {
		this.engine = new ReplyGuard(client, EngineTypesGateway.SHAPES);
	}

	/** @inheritdoc */
	async list(): Promise<readonly TypeStatus[]> {
		const rows = await this.engine.request('types.list', {});
		return rows.map(({ type, enabled, dirExists }) => ({ type, enabled, dirExists }));
	}

	/** @inheritdoc */
	async setEnabled(type: string, enabled: boolean): Promise<void> {
		await this.engine.request('types.set_enabled', { type, enabled });
	}

	/**
	 * Says whether a value is the reply of `types.list`.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is a list of rows.
	 * @example
	 * EngineTypesGateway.isRows([]); // true
	 */
	private static isRows(value: unknown): value is EngineResult<'types.list'> {
		return ShapeGuard.isListOf(value, EngineTypesGateway.isRow);
	}

	/**
	 * Says whether a value is one row of `types.list`.
	 *
	 * @param value - Anything.
	 * @returns `true` when every field is of its type.
	 * @example
	 * EngineTypesGateway.isRow({ type: 'Invented' }); // false
	 */
	private static isRow(value: unknown): value is EngineResult<'types.list'>[number] {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['type']) && ShapeGuard.isText(value['dir'])
			&& ShapeGuard.isFlag(value['enabled']) && ShapeGuard.isFlag(value['dirExists']);
	}

	/**
	 * Says whether a value is the reply of `types.set_enabled`.
	 *
	 * @param value - Anything.
	 * @returns `true` when every field is of its type.
	 * @example
	 * EngineTypesGateway.isChange({ type: 'Invented', enabled: true, created: false }); // true
	 */
	private static isChange(value: unknown): value is EngineResult<'types.set_enabled'> {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['type'])
			&& ShapeGuard.isFlag(value['enabled']) && ShapeGuard.isFlag(value['created']);
	}
}
