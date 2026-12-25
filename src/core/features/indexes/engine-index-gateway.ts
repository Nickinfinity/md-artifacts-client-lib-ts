import * as path from 'node:path';
import type { EngineClient } from '../../engine/engine-client.js';
import type { EngineResult } from '../../engine/ops.js';
import { ReplyGuard, type ReplyShapes } from '../../gateways/reply-guard.js';
import { WireShape } from '../../gateways/wire-shape.js';
import { ShapeGuard } from '../../shape/shape-guard.js';
import type { IndexGateway, IndexPlan, IndexStep } from './indexes-gateway.js';

type WirePlan = EngineResult<'index.plan'>;
type WireStep = WirePlan['steps'][number];
type WireRejected = WirePlan['rejected'][number];

/**
 * `IndexGateway` over the engine. It caches nothing and handles no error.
 *
 * Pattern: Adapter
 *
 * @example
 * const indexes: IndexGateway = new EngineIndexGateway(client);
 */
export class EngineIndexGateway implements IndexGateway {
	private static readonly shapes: ReplyShapes<'index.plan'> = {
		'index.plan': (reply): reply is WirePlan => EngineIndexGateway.isPlan(reply),
	};

	private readonly engine: ReplyGuard<'index.plan'>;

	/**
	 * Takes the engine.
	 *
	 * @param client - Answers the requests.
	 * @example
	 * new EngineIndexGateway(client);
	 */
	constructor(client: EngineClient) {
		this.engine = new ReplyGuard(client, EngineIndexGateway.shapes);
	}

	/** @inheritdoc */
	async plan(index: string, options: { readonly mirrorFrom: string }): Promise<IndexPlan> {
		const reply = await this.engine.request('index.plan', { path: index, mirrorFrom: options.mirrorFrom });
		const folder = path.posix.dirname(index);
		return {
			steps: reply.steps.map(step => EngineIndexGateway.step(step, folder)),
			rejected: reply.rejected.map(({ raw, code }) => ({ link: raw, code })),
		};
	}

	/**
	 * One step under its domain names. The engine lists the folder that mirrors the index first.
	 *
	 * @param wire - The step.
	 * @param folder - The folder of the index, where its `relPath` starts.
	 * @returns The domain form.
	 * @example
	 * reply.steps.map(step => EngineIndexGateway.step(step, 'Templates'));
	 */
	private static step({ raw, relPath, candidates, skip }: WireStep, folder: string): IndexStep {
		return {
			link: raw,
			path: path.posix.join(folder, relPath),
			destinations: candidates.map((candidate, at) => ({ folder: candidate, mirrored: at === 0 })),
			...(skip && { skip: { code: skip.code, params: skip.params } }),
		};
	}

	/**
	 * Says whether a value is the reply of `index.plan`.
	 *
	 * @param reply - Anything.
	 * @returns `true` when every step and every rejected link has its shape.
	 * @example
	 * EngineIndexGateway.isPlan({ steps: [], rejected: [] }); // true
	 */
	private static isPlan(reply: unknown): reply is WirePlan {
		return ShapeGuard.isRecord(reply)
			&& ShapeGuard.isListOf(reply['steps'], (step): step is WireStep => EngineIndexGateway.isStep(step))
			&& ShapeGuard.isListOf(reply['rejected'], (entry): entry is WireRejected => EngineIndexGateway.isRejected(entry));
	}

	/**
	 * Says whether a value is one step.
	 *
	 * @param value - Anything.
	 * @returns `true` when every field has its type.
	 * @example
	 * EngineIndexGateway.isStep({}); // false
	 */
	private static isStep(value: unknown): value is WireStep {
		return ShapeGuard.isRecord(value)
			&& ShapeGuard.isText(value['raw']) && ShapeGuard.isText(value['relPath']) && ShapeGuard.isText(value['relDir'])
			&& WireShape.isTextList(value['candidates'])
			&& WireShape.isOptional(value['skip'], ShapeGuard.isErrorData);
	}

	/**
	 * Says whether a value is one rejected link.
	 *
	 * @param value - Anything.
	 * @returns `true` when both fields are texts.
	 * @example
	 * EngineIndexGateway.isRejected({ raw: '../x', code: 'path.parent_segment' }); // true
	 */
	private static isRejected(value: unknown): value is WireRejected {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['raw']) && ShapeGuard.isText(value['code']);
	}
}
