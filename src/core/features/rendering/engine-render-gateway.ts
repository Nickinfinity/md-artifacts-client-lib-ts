import type { NoteBlock, NoteDraft, VariableValues } from '../../contracts/note.js';
import { EngineRequestError, type EngineErrorData } from '../../contracts/request-error.js';
import type { EngineClient } from '../../engine/engine-client.js';
import type { EngineResult, ModelBlock } from '../../engine/ops.js';
import { NoteTranslator } from '../../gateways/note-translator.js';
import { ReplyGuard, type ReplyShapes } from '../../gateways/reply-guard.js';
import { WireShape } from '../../gateways/wire-shape.js';
import { ShapeGuard } from '../../shape/shape-guard.js';
import type { DraftSource, FileTarget, RenderGateway, RenderResult, WrittenFile } from './rendering-gateway.js';

/** The ops of this adapter. */
type RenderOp = 'artifact.render' | 'artifact.write_file' | 'artifact.prefill' | 'render.text';

/**
 * Translates `RenderGateway` to engine ops and the replies back. Guards every reply, asks nothing,
 * retries nothing.
 *
 * Pattern: Adapter
 *
 * @example
 * const rendering: RenderGateway = new EngineRenderGateway(client);
 */
export class EngineRenderGateway implements RenderGateway {
	private static readonly SHAPES: ReplyShapes<RenderOp> = {
		'artifact.render': (reply): reply is EngineResult<'artifact.render'> => EngineRenderGateway.isRendered(reply),
		'render.text': (reply): reply is EngineResult<'render.text'> => EngineRenderGateway.isRendered(reply),
		'artifact.write_file': (reply): reply is EngineResult<'artifact.write_file'> => WireShape.isWritten(reply) && EngineRenderGateway.isChecked(reply),
		'artifact.prefill': (reply): reply is EngineResult<'artifact.prefill'> => WireShape.isNoteHead(reply)
			&& ShapeGuard.isListOf(reply['blocks'], EngineRenderGateway.isBlock) && reply['blocks'].length === 1,
	};

	private readonly engine: ReplyGuard<RenderOp>;

	/**
	 * Takes the engine.
	 *
	 * @param client - Answers the requests.
	 * @example
	 * new EngineRenderGateway(client);
	 */
	constructor(client: EngineClient) {
		this.engine = new ReplyGuard(client, EngineRenderGateway.SHAPES);
	}

	/** @inheritdoc */
	async note(path: string, { code, values, block }: { readonly code: string; readonly values: VariableValues; readonly block?: number }): Promise<RenderResult> {
		return EngineRenderGateway.result(await this.engine.request('artifact.render', { path, block, code, values: EngineRenderGateway.sendable(values) }));
	}

	/** @inheritdoc */
	async text(text: string, values: VariableValues): Promise<RenderResult> {
		return EngineRenderGateway.result(await this.engine.request('render.text', { text, values: EngineRenderGateway.sendable(values) }));
	}

	/** @inheritdoc */
	async writeFile(path: string, target: FileTarget, { values, block }: { readonly values: VariableValues; readonly block?: number }): Promise<WrittenFile> {
		const reply = await this.engine.request('artifact.write_file', {
			path, block, values: EngineRenderGateway.sendable(values),
			workspaceRoot: target.workspaceRoot, destDir: target.folder, fileName: target.fileName, expectedHash: target.replaces,
		});
		return { path: reply.path, warnings: EngineRenderGateway.warnings(reply.warnings), containsEscape: reply.containsEscape };
	}

	/** @inheritdoc */
	async draftFrom({ from, type, text, languageId, fileName }: DraftSource): Promise<NoteDraft> {
		const reply = await this.engine.request('artifact.prefill', { source: from, type, text, languageId, fileName });
		return {
			type: reply.artifactType, title: reply.title ?? '', description: reply.description ?? '', tags: reply.tags ?? [],
			properties: NoteTranslator.properties(reply),
			blocks: (reply.blocks ?? []).map(block => EngineRenderGateway.block(block)),
		};
	}

	/**
	 * Refuses values that must not be sent: a deep one breaks the reply and ends the session for all.
	 *
	 * @param values - What the caller typed.
	 * @returns The same values.
	 * @throws {EngineRequestError} `protocol.parse_error` for values too deep, as the engine says of such a
	 * line, or of another shape.
	 * @example
	 * EngineRenderGateway.sendable({ 'VK-a': '1' });
	 */
	private static sendable(values: VariableValues): VariableValues {
		if (!WireShape.isValueRecord(values)) { throw new EngineRequestError({ code: 'protocol.parse_error', params: {} }); }
		return values;
	}

	/**
	 * A rendered reply under the names of the contract.
	 *
	 * @param reply - A guarded reply.
	 * @returns The result.
	 * @example
	 * EngineRenderGateway.result({ output: 'a', warnings: [], containsEscape: false }).text; // 'a'
	 */
	private static result(reply: EngineResult<'render.text'>): RenderResult {
		return { text: reply.output, warnings: EngineRenderGateway.warnings(reply.warnings), containsEscape: reply.containsEscape };
	}

	/**
	 * The warnings, field by field.
	 *
	 * @param wire - Guarded warnings.
	 * @returns Them as errors.
	 * @example
	 * EngineRenderGateway.warnings(reply.warnings);
	 */
	private static warnings(wire: EngineResult<'render.text'>['warnings']): readonly EngineErrorData[] {
		return wire.map(({ code, params }) => ({ code, params: { ...params } }));
	}

	/**
	 * A block of a draft; what the reply leaves out is empty.
	 *
	 * @param wire - A guarded block.
	 * @returns The block.
	 * @example
	 * EngineRenderGateway.block({}).code; // ''
	 */
	private static block({ heading = '', description = '', language = '', code = '', vars = [] }: ModelBlock): NoteBlock {
		return { heading, description, language, code, variables: vars.map(({ name, value }) => ({ name, value })) };
	}

	/**
	 * Says whether a reply has warnings and the escape flag. A missing flag is refused, never `false`.
	 *
	 * @param value - Anything.
	 * @returns `true` when both have their types.
	 * @example
	 * EngineRenderGateway.isChecked({ warnings: [] }); // false
	 */
	private static isChecked(value: unknown): boolean {
		return ShapeGuard.isRecord(value) && ShapeGuard.isListOf(value['warnings'], ShapeGuard.isErrorData) && ShapeGuard.isFlag(value['containsEscape']);
	}

	/**
	 * Says whether a value is a rendered text.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is.
	 * @example
	 * EngineRenderGateway.isRendered({ output: 'a' }); // false
	 */
	private static isRendered(value: unknown): boolean {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['output']) && EngineRenderGateway.isChecked(value);
	}

	/**
	 * Says whether a value is a block of a write model.
	 *
	 * @param value - Anything.
	 * @returns `true` when every field is absent or has its type.
	 * @example
	 * EngineRenderGateway.isBlock({ code: 5 }); // false
	 */
	private static isBlock(value: unknown): value is ModelBlock {
		return ShapeGuard.isRecord(value)
			&& ['heading', 'description', 'language', 'code'].every(key => WireShape.isOptional(value[key], ShapeGuard.isText))
			&& WireShape.isOptional(value['vars'], EngineRenderGateway.isValueList);
	}

	/**
	 * Says whether a value is the variables of a write model.
	 *
	 * @param value - Anything.
	 * @returns `true` when each has a name and a value.
	 * @example
	 * EngineRenderGateway.isValueList([{ name: 'VK-a' }]); // false
	 */
	private static isValueList(value: unknown): value is NonNullable<ModelBlock['vars']> {
		return Array.isArray(value) && value.every(entry => ShapeGuard.isRecord(entry) && ShapeGuard.isText(entry['name']) && WireShape.isValue(entry['value']));
	}
}
