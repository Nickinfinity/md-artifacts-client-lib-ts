import type { ArtifactGateway } from '../contracts/artifact-gateway.js';
import type { Kind } from '../contracts/kind.js';
import type { Note, NoteBlock, NoteDraft, NoteEntry, NoteLayout, NoteListing, NoteProperties } from '../contracts/note.js';
import { EngineRequestError } from '../contracts/request-error.js';
import type { EngineClient } from '../engine/engine-client.js';
import type { EngineArtifact, EngineBlock, EngineModel, EngineResult, Frontmatter, Layout, RegionLayout, TreeFile } from '../engine/ops.js';
import { ShapeGuard } from '../shape/shape-guard.js';
import { NoteRef } from '../vault/note-ref.js';
import { NoteTranslator } from './note-translator.js';
import { ReplyGuard, type ReplyShapes } from './reply-guard.js';
import { WireShape } from './wire-shape.js';

/** The ops this adapter sends. */
type ArtifactOp = 'artifact.tree' | 'artifact.read' | 'artifact.create' | 'artifact.update' | 'artifact.patch' | 'artifact.delete';

/** What `NoteDraft.layout` holds. Only this adapter builds or reads it. */
type SavedLayout = { readonly layout?: Layout; readonly index?: boolean; readonly paths?: readonly string[] };

/**
 * The notes of every kind, over the `artifact.*` ops of the engine.
 *
 * Pattern: Adapter
 *
 * @example
 * const artifacts: ArtifactGateway = new EngineArtifactGateway(client);
 */
export class EngineArtifactGateway implements ArtifactGateway {
	private static readonly shapes: ReplyShapes<ArtifactOp> = {
		'artifact.tree': (reply): reply is EngineResult<'artifact.tree'> => EngineArtifactGateway.isTree(reply),
		'artifact.read': (reply): reply is EngineArtifact => EngineArtifactGateway.isArtifact(reply),
		'artifact.create': (reply): reply is EngineResult<'artifact.create'> => WireShape.isWritten(reply),
		'artifact.update': (reply): reply is EngineResult<'artifact.update'> => WireShape.isWritten(reply),
		'artifact.patch': (reply): reply is EngineResult<'artifact.patch'> => WireShape.isWritten(reply),
		'artifact.delete': (reply): reply is EngineResult<'artifact.delete'> => ShapeGuard.isRecord(reply) && ShapeGuard.isText(reply['path']),
	};

	private readonly engine: ReplyGuard<ArtifactOp>;

	/**
	 * Takes the engine and the facts of the types.
	 *
	 * @param client - Answers the requests.
	 * @param kinds - Gives the facts when a read needs them; a `KindCatalog` is what it resolves with.
	 * @example
	 * new EngineArtifactGateway(client, () => mda.kinds());
	 */
	constructor(client: EngineClient, private readonly kinds: () => Promise<{ get(type: string): Kind }>) {
		this.engine = new ReplyGuard(client, EngineArtifactGateway.shapes);
	}

	/** @inheritdoc */
	async list(type: string, folder?: string): Promise<NoteListing> {
		const { dirs, files } = await this.engine.request('artifact.tree', { type, dir: folder });
		return { folders: dirs, notes: files.map(file => EngineArtifactGateway.entry(file)) };
	}

	/** @inheritdoc */
	async read(path: string): Promise<Note> {
		const reply = await this.engine.request('artifact.read', { path });
		// The reply cannot say it: a note of code may hold a lone fence of variables, which must stay.
		const { content } = (await this.kinds()).get(reply.frontmatter.artifactType);
		return EngineArtifactGateway.note(reply, content === 'variables');
	}

	/** @inheritdoc */
	async create(path: string, draft: NoteDraft): Promise<NoteRef> {
		const written = await this.engine.request('artifact.create', { path, model: EngineArtifactGateway.model(draft) });
		return new NoteRef(written.path, written.hash);
	}

	/** @inheritdoc */
	async update(ref: NoteRef, draft: NoteDraft): Promise<NoteRef> {
		const model = EngineArtifactGateway.model(draft);
		const { hash } = await this.engine.request('artifact.update', { path: ref.path, expectedHash: ref.hash, model });
		return ref.next(hash);
	}

	/** @inheritdoc */
	async patchDescription(ref: NoteRef, description: string): Promise<NoteRef> {
		const edit = { field: 'description', value: description } as const;
		const { hash } = await this.engine.request('artifact.patch', { path: ref.path, expectedHash: ref.hash, edit });
		return ref.next(hash);
	}

	/** @inheritdoc */
	async patchCode(ref: NoteRef, code: string, block?: { readonly index: number; readonly heading: string }): Promise<NoteRef> {
		const edit = { field: 'code', code, block: block?.index, heading: block?.heading } as const;
		const { hash } = await this.engine.request('artifact.patch', { path: ref.path, expectedHash: ref.hash, edit });
		return ref.next(hash);
	}

	/** @inheritdoc */
	async delete(ref: NoteRef): Promise<void> {
		await this.engine.request('artifact.delete', { path: ref.path, expectedHash: ref.hash });
	}

	/**
	 * One row of a listing.
	 *
	 * @param file - The row of the wire.
	 * @returns The entry.
	 * @example
	 * files.map(file => EngineArtifactGateway.entry(file));
	 */
	private static entry({ path, name, title = '', description = '', error }: TreeFile): NoteEntry {
		return { path, name, title, description, ...NoteTranslator.error(error) };
	}

	/**
	 * A read reply as a note.
	 *
	 * @param reply - The guarded reply.
	 * @param holdsVariables - Says whether its kind holds variables.
	 * @returns The note.
	 * @example
	 * EngineArtifactGateway.note(reply, false).ref.hash;
	 */
	private static note(reply: EngineArtifact, holdsVariables: boolean): Note {
		const { frontmatter, blocks } = reply;
		const whole: EngineBlock = {
			heading: '', description: '', code: reply.code, fenceLang: frontmatter.language, vars: reply.vars,
		};
		return {
			ref: new NoteRef(reply.filePath, reply.hash), name: reply.fileName, isIndex: frontmatter.index === true,
			type: frontmatter.artifactType, title: frontmatter.title ?? '', description: frontmatter.description ?? '',
			tags: frontmatter.tags ?? [], properties: NoteTranslator.properties(frontmatter),
			blocks: (blocks.length === 0 ? [whole] : blocks).map(block => EngineArtifactGateway.block(block, holdsVariables)),
			layout: EngineArtifactGateway.layout(reply),
		};
	}

	/**
	 * One block of a note.
	 *
	 * @param wire - The block of the wire.
	 * @param holdsVariables - Says whether its note holds variables: then it has no language and no code.
	 * @returns The domain form.
	 * @example
	 * blocks.map(block => EngineArtifactGateway.block(block, false));
	 */
	private static block({ heading, description, code, fenceLang = '', vars }: EngineBlock, holdsVariables: boolean): NoteBlock {
		return {
			heading, description, language: holdsVariables ? '' : fenceLang, code: holdsVariables ? '' : code,
			variables: vars.map(wire => NoteTranslator.variable(wire)),
		};
	}

	/**
	 * What a save of this read must hand back.
	 *
	 * @param reply - The guarded reply.
	 * @returns The opaque layout; `{}` for a plain note.
	 * @example
	 * EngineArtifactGateway.layout(reply);
	 */
	private static layout({ layout, frontmatter }: EngineArtifact): NoteLayout {
		return {
			...(layout === undefined ? {} : { layout: EngineArtifactGateway.copy(layout) }),
			...EngineArtifactGateway.pick(frontmatter, ['index', 'paths']),
		};
	}

	/**
	 * A draft as the model of a write.
	 *
	 * @param draft - The draft.
	 * @returns The model.
	 * @throws {EngineRequestError} `protocol.parse_error` for a variable whose value is too deep, as the
	 * engine says of such a line, or has another shape; `client.protocol` for properties or a layout of another shape.
	 * @example
	 * const model = EngineArtifactGateway.model(draft);
	 */
	private static model(draft: NoteDraft): EngineModel {
		const saved: unknown = draft.layout === undefined ? {} : draft.layout;
		if (!EngineArtifactGateway.hasValues(draft.blocks)) { throw new EngineRequestError({ code: 'protocol.parse_error', params: {} }); }
		if (!EngineArtifactGateway.isProperties(draft.properties) || !EngineArtifactGateway.isSaved(saved)) {
			throw EngineRequestError.client('client.protocol');
		}
		return {
			...NoteTranslator.model(draft),
			...EngineArtifactGateway.pick(saved, ['index', 'paths']),
			layout: saved.layout === undefined ? undefined : EngineArtifactGateway.copy(saved.layout),
		};
	}

	/**
	 * A layout field by field, so that no unknown key travels.
	 *
	 * @param layout - A guarded layout.
	 * @returns The copy.
	 * @example
	 * EngineArtifactGateway.copy({ payload: 'bare' });
	 */
	private static copy(layout: Layout): Layout {
		const regions = layout.regions?.map((region): RegionLayout => ({ name: region.name, ...EngineArtifactGateway.pick(region, ['notes', 'rule']) }));
		return { ...EngineArtifactGateway.pick(layout, ['payload', 'notes']), ...(regions === undefined ? {} : { regions }) };
	}

	/**
	 * The named fields that are set.
	 *
	 * @param from - The object.
	 * @param keys - The fields.
	 * @returns A new object without the absent ones.
	 * @example
	 * EngineArtifactGateway.pick({ a: 1, b: 2 }, ['a']); // { a: 1 }
	 */
	private static pick<T, K extends keyof T>(from: T, keys: readonly K[]): Partial<Pick<T, K>> {
		const picked: Partial<Pick<T, K>> = {};
		for (const key of keys) {
			if (from[key] !== undefined) { picked[key] = from[key]; }
		}
		return picked;
	}

	/**
	 * Says whether a value is the reply of a listing.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is.
	 * @example
	 * EngineArtifactGateway.isTree({ dirs: [], files: [] }); // true
	 */
	private static isTree(value: unknown): value is EngineResult<'artifact.tree'> {
		return ShapeGuard.isRecord(value) && WireShape.isTextList(value['dirs'])
			&& ShapeGuard.isListOf(value['files'], (file): file is TreeFile => EngineArtifactGateway.isRow(file));
	}

	/**
	 * Says whether a value is one row of a listing.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is.
	 * @example
	 * EngineArtifactGateway.isRow({ path: 'a.md', name: 'a' }); // true
	 */
	private static isRow(value: unknown): value is TreeFile {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['path']) && ShapeGuard.isText(value['name'])
			&& WireShape.isOptional(value['title'], ShapeGuard.isText) && WireShape.isOptional(value['description'], ShapeGuard.isText)
			&& WireShape.isOptional(value['error'], (error): error is NonNullable<TreeFile['error']> => WireShape.isEntryError(error));
	}

	/**
	 * Says whether a value is the reply of a read.
	 *
	 * @param value - Anything.
	 * @returns `true` when every field that is mapped has its type.
	 * @example
	 * EngineArtifactGateway.isArtifact({}); // false
	 */
	private static isArtifact(value: unknown): value is EngineArtifact {
		return ShapeGuard.isRecord(value)
			&& ['filePath', 'fileName', 'hash', 'code'].every(key => ShapeGuard.isText(value[key]))
			&& EngineArtifactGateway.isFrontmatter(value['frontmatter'])
			&& ShapeGuard.isListOf(value['vars'], WireShape.isVariable)
			&& ShapeGuard.isListOf(value['blocks'], (block): block is EngineBlock => EngineArtifactGateway.isBlock(block))
			&& WireShape.isOptional(value['layout'], (layout): layout is Layout => EngineArtifactGateway.isLayout(layout));
	}

	/**
	 * Says whether a value is the frontmatter of a read.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is.
	 * @example
	 * EngineArtifactGateway.isFrontmatter({ artifactType: 'Invented' }); // true
	 */
	private static isFrontmatter(value: unknown): value is Frontmatter {
		return WireShape.isNoteHead(value) && WireShape.isOptional(value['language'], ShapeGuard.isText)
			&& WireShape.isOptional(value['index'], ShapeGuard.isFlag) && WireShape.isOptional(value['paths'], WireShape.isTextList);
	}

	/**
	 * Says whether a value is a block of a read.
	 *
	 * @param value - Anything.
	 * @returns `true` when it is.
	 * @example
	 * EngineArtifactGateway.isBlock({ heading: '', description: '', code: '', vars: [] }); // true
	 */
	private static isBlock(value: unknown): value is EngineBlock {
		return ShapeGuard.isRecord(value)
			&& ['heading', 'description', 'code'].every(key => ShapeGuard.isText(value[key]))
			&& WireShape.isOptional(value['fenceLang'], ShapeGuard.isText)
			&& ShapeGuard.isListOf(value['vars'], WireShape.isVariable);
	}

	/**
	 * Says whether a value is the layout of a file.
	 *
	 * @param value - Anything.
	 * @returns `true` when every known field has its type.
	 * @example
	 * EngineArtifactGateway.isLayout({ payload: 'bare' }); // true
	 */
	private static isLayout(value: unknown): value is Layout {
		return ShapeGuard.isRecord(value)
			&& [undefined, 'fence', 'bare', 'flags'].some(payload => value['payload'] === payload)
			&& WireShape.isOptional(value['notes'], ShapeGuard.isText)
			&& WireShape.isOptional(value['regions'], (regions): regions is readonly RegionLayout[] =>
				ShapeGuard.isListOf(regions, (region): region is RegionLayout => ShapeGuard.isRecord(region) && ShapeGuard.isText(region['name'])
					&& WireShape.isOptional(region['notes'], ShapeGuard.isText) && WireShape.isOptional(region['rule'], ShapeGuard.isFlag)));
	}

	/**
	 * Says whether the layout of a draft is one that `read` built.
	 *
	 * @param value - Anything.
	 * @returns `true` when every known field has its type.
	 * @example
	 * EngineArtifactGateway.isSaved({ index: 'yes' }); // false
	 */
	private static isSaved(value: unknown): value is SavedLayout {
		return ShapeGuard.isRecord(value)
			&& WireShape.isOptional(value['layout'], (layout): layout is Layout => EngineArtifactGateway.isLayout(layout))
			&& WireShape.isOptional(value['index'], ShapeGuard.isFlag)
			&& WireShape.isOptional(value['paths'], WireShape.isTextList);
	}

	/**
	 * Says whether the properties of a draft are texts and lists of texts.
	 *
	 * @param value - Anything.
	 * @returns `true` when they are.
	 * @example
	 * EngineArtifactGateway.isProperties({ extension: 'tsx' }); // true
	 */
	private static isProperties(value: unknown): value is NoteProperties {
		return ShapeGuard.isRecord(value) && Object.values(value).every(field => ShapeGuard.isText(field) || WireShape.isTextList(field));
	}

	/**
	 * Says whether every variable of a draft has a value that can be sent: a value nested too deep
	 * would overflow the stack on its way out.
	 *
	 * @param blocks - The blocks of the draft.
	 * @returns `true` when they can.
	 * @example
	 * EngineArtifactGateway.hasValues(draft.blocks);
	 */
	private static hasValues(blocks: readonly NoteBlock[]): boolean {
		return blocks.every(block => block.variables.every(variable => WireShape.isValue(variable.value)));
	}
}
