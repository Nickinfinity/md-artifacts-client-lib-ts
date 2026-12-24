import type { NoteVariable, VariableValues } from '../../contracts/note.js';
import { EngineRequestError } from '../../contracts/request-error.js';
import type { EngineClient } from '../../engine/engine-client.js';
import type { EngineMethod, EngineParams, EngineResult } from '../../engine/ops.js';
import { NoteTranslator } from '../../gateways/note-translator.js';
import { ReplyGuard, type ReplyShapes } from '../../gateways/reply-guard.js';
import { WireShape } from '../../gateways/wire-shape.js';
import { ShapeGuard } from '../../shape/shape-guard.js';
import { NoteRef } from '../../vault/note-ref.js';
import type { AppliedSet, VariableSet, VariableSetRef, VariablesFile, VariablesGateway } from './variables-gateway.js';

/** The ops that change a file in place: they take its path and hash. */
type EditOp = Extract<EngineMethod, `vars.${'meta' | 'subset' | 'var'}.${string}`>;

type Op = EditOp | 'vars.list' | 'vars.file.new' | 'varsets.apply' | 'varsets.save';

type WireFile = EngineResult<'vars.list'>['files'][number];
type WireSet = WireFile['subsets'][number];

const FILE_SHAPES: readonly unknown[] = ['blank', 'flat', 'sets'] satisfies readonly NonNullable<WireFile['shape']>[];
const ACTIONS: readonly unknown[] = ['filled', 'overridden', 'kept'] satisfies readonly AppliedSet['changes'][number]['action'][];

/**
 * Translates `VariablesGateway` to engine ops, and the replies back to domain types.
 *
 * Pattern: Adapter
 *
 * @example
 * const variables = new EngineVariablesGateway(client);
 */
export class EngineVariablesGateway implements VariablesGateway {
	private static readonly shapes: ReplyShapes<Op> = {
		'vars.list': EngineVariablesGateway.isListing,
		'vars.file.new': EngineVariablesGateway.isWritten,
		'vars.meta.tags': EngineVariablesGateway.isWritten,
		'vars.subset.add': EngineVariablesGateway.isWritten,
		'vars.subset.rename': EngineVariablesGateway.isWritten,
		'vars.subset.describe': EngineVariablesGateway.isWritten,
		'vars.subset.delete': EngineVariablesGateway.isWritten,
		'vars.var.add': EngineVariablesGateway.isWritten,
		'vars.var.set': EngineVariablesGateway.isWritten,
		'vars.var.rename': EngineVariablesGateway.isWritten,
		'vars.var.delete': EngineVariablesGateway.isWritten,
		'varsets.apply': EngineVariablesGateway.isApplied,
		'varsets.save': EngineVariablesGateway.isWritten,
	};

	private readonly engine: ReplyGuard<Op>;

	/**
	 * Takes the engine.
	 *
	 * @param client - Answers the requests.
	 * @example
	 * new EngineVariablesGateway(client);
	 */
	constructor(client: EngineClient) {
		this.engine = new ReplyGuard(client, EngineVariablesGateway.shapes);
	}

	/** @inheritdoc */
	async list(): Promise<readonly VariablesFile[]> {
		const { files } = await this.engine.request('vars.list', {});
		return files.map(file => EngineVariablesGateway.file(file));
	}

	/** @inheritdoc */
	async createFile(title: string): Promise<NoteRef> {
		const { path, hash } = await this.engine.request('vars.file.new', { title });
		return new NoteRef(path, hash);
	}

	/** @inheritdoc */
	async saveValues({ title, description, tags, values }: Parameters<VariablesGateway['saveValues']>[0]): Promise<NoteRef> {
		EngineVariablesGateway.refuseUnless(WireShape.isValueRecord(values));
		const { path, hash } = await this.engine.request('varsets.save', { title, description, tags, values });
		return new NoteRef(path, hash);
	}

	/** @inheritdoc */
	setTags(ref: NoteRef, tags: readonly string[]): Promise<NoteRef> {
		return this.edit('vars.meta.tags', ref, { ...EngineVariablesGateway.stamp(ref), tags });
	}

	/** @inheritdoc */
	addSet(ref: NoteRef, heading: string): Promise<NoteRef> {
		return this.edit('vars.subset.add', ref, { ...EngineVariablesGateway.stamp(ref), heading });
	}

	/** @inheritdoc */
	renameSet(ref: NoteRef, set: VariableSetRef, heading: string): Promise<NoteRef> {
		return this.edit('vars.subset.rename', ref, { ...EngineVariablesGateway.stamp(ref), subset: EngineVariablesGateway.subset(set), heading });
	}

	/** @inheritdoc */
	describeSet(ref: NoteRef, set: VariableSetRef, description: string): Promise<NoteRef> {
		return this.edit('vars.subset.describe', ref, { ...EngineVariablesGateway.stamp(ref), subset: EngineVariablesGateway.subset(set), description });
	}

	/** @inheritdoc */
	deleteSet(ref: NoteRef, set: VariableSetRef): Promise<NoteRef> {
		return this.edit('vars.subset.delete', ref, { ...EngineVariablesGateway.stamp(ref), subset: EngineVariablesGateway.subset(set) });
	}

	/** @inheritdoc */
	async addVariable(ref: NoteRef, set: VariableSetRef | undefined, { name, value }: NoteVariable): Promise<NoteRef> {
		EngineVariablesGateway.refuseUnless(WireShape.isValue(value));
		return this.edit('vars.var.add', ref, { ...EngineVariablesGateway.stamp(ref), subset: set && EngineVariablesGateway.subset(set), name, value });
	}

	/** @inheritdoc */
	async setVariable(ref: NoteRef, set: VariableSetRef | undefined, { name, value }: NoteVariable): Promise<NoteRef> {
		EngineVariablesGateway.refuseUnless(WireShape.isValue(value));
		return this.edit('vars.var.set', ref, { ...EngineVariablesGateway.stamp(ref), subset: set && EngineVariablesGateway.subset(set), name, value });
	}

	/** @inheritdoc */
	renameVariable(ref: NoteRef, set: VariableSetRef | undefined, name: string, newName: string): Promise<NoteRef> {
		return this.edit('vars.var.rename', ref, { ...EngineVariablesGateway.stamp(ref), subset: set && EngineVariablesGateway.subset(set), name, newName });
	}

	/** @inheritdoc */
	deleteVariable(ref: NoteRef, set: VariableSetRef | undefined, name: string): Promise<NoteRef> {
		return this.edit('vars.var.delete', ref, { ...EngineVariablesGateway.stamp(ref), subset: set && EngineVariablesGateway.subset(set), name });
	}

	/** @inheritdoc */
	async apply(path: string, set: VariableSetRef | undefined, values: VariableValues): Promise<AppliedSet> {
		EngineVariablesGateway.refuseUnless(WireShape.isValueRecord(values));
		const reply = await this.engine.request('varsets.apply', { path, subset: set && EngineVariablesGateway.subset(set), values });
		return {
			values: reply.values,
			changes: reply.changes.map(({ name, oldValue, newValue, action }) => ({ name, before: oldValue, after: newValue, action })),
		};
	}

	/**
	 * Sends one edit.
	 *
	 * @param method - The op.
	 * @param ref - The file before the edit.
	 * @param params - The params of the op, the stamp of `ref` among them.
	 * @returns The file after the edit.
	 * @example
	 * this.edit('vars.subset.add', ref, { ...EngineVariablesGateway.stamp(ref), heading: 'Dev' });
	 */
	private async edit<E extends EditOp>(method: E, ref: NoteRef, params: EngineParams<E>): Promise<NoteRef> {
		// Every edit replies alike, but the compiler cannot narrow the result of a generic op.
		const reply = await this.engine.request(method, params) as EngineResult<EditOp>;
		return ref.next(reply.hash);
	}

	/**
	 * Stops a value before it is sent: one that is too deep gets a reply that ends the session, for every
	 * other request too.
	 *
	 * @param fits - Whether the value has a wire shape.
	 * @throws {EngineRequestError} `protocol.parse_error` when it has not: the engine says so of a line that is too deep.
	 * @example
	 * EngineVariablesGateway.refuseUnless(WireShape.isValue(value));
	 */
	private static refuseUnless(fits: boolean): void {
		if (!fits) { throw new EngineRequestError({ code: 'protocol.parse_error', params: {} }); }
	}

	/**
	 * The params that say which file, in which state.
	 *
	 * @param ref - The file.
	 * @returns Its path and hash, as an edit names them.
	 * @example
	 * EngineVariablesGateway.stamp(ref).expectedHash === ref.hash; // true
	 */
	private static stamp(ref: NoteRef): { readonly path: string; readonly expectedHash: string } {
		return { path: ref.path, expectedHash: ref.hash };
	}

	/**
	 * Names a set for the engine. A whole set passes too, so its other fields are left behind.
	 *
	 * @param set - The set.
	 * @returns Its position and heading.
	 * @example
	 * EngineVariablesGateway.subset(file.sets[0]);
	 */
	private static subset({ index, heading }: VariableSetRef): VariableSetRef {
		return { index, heading };
	}

	/**
	 * One file of a listing. An error of the file wins over that of its variables.
	 *
	 * @param wire - The file.
	 * @returns The domain form.
	 * @example
	 * files.map(file => EngineVariablesGateway.file(file));
	 */
	private static file(wire: WireFile): VariablesFile {
		return {
			path: wire.path, name: wire.name, title: wire.title ?? '', description: wire.description ?? '', tags: wire.tags ?? [],
			hasSets: wire.shape === 'sets', sets: wire.subsets.map(set => EngineVariablesGateway.set(set)),
			...NoteTranslator.error(wire.error ?? wire.varsError),
		};
	}

	/**
	 * One set of a file.
	 *
	 * @param wire - The set.
	 * @returns The domain form.
	 * @example
	 * wire.subsets.map(set => EngineVariablesGateway.set(set));
	 */
	private static set(wire: WireSet): VariableSet {
		return {
			index: wire.index, heading: wire.heading, description: wire.description,
			variables: wire.vars.map(variable => NoteTranslator.variable(variable)),
			...NoteTranslator.error(wire.varsError),
		};
	}

	/**
	 * Guards the reply of a write.
	 *
	 * @param reply - Anything.
	 * @returns `true` for a path with a hash.
	 * @example
	 * EngineVariablesGateway.isWritten({}); // false
	 */
	private static isWritten(reply: unknown): reply is EngineResult<'vars.file.new'> {
		return WireShape.isWritten(reply);
	}

	/**
	 * Guards the reply of `vars.list`.
	 *
	 * @param reply - Anything.
	 * @returns `true` when every file has its shape.
	 * @example
	 * EngineVariablesGateway.isListing({ files: [] }); // true
	 */
	private static isListing(reply: unknown): reply is EngineResult<'vars.list'> {
		return ShapeGuard.isRecord(reply) && ShapeGuard.isListOf(reply['files'], EngineVariablesGateway.isFile);
	}

	/**
	 * Guards one file of a listing.
	 *
	 * @param value - Anything.
	 * @returns `true` when it has its shape.
	 * @example
	 * EngineVariablesGateway.isFile(null); // false
	 */
	private static isFile(value: unknown): value is WireFile {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['path']) && ShapeGuard.isText(value['name'])
			&& WireShape.isOptional(value['title'], ShapeGuard.isText) && WireShape.isOptional(value['description'], ShapeGuard.isText)
			&& WireShape.isOptional(value['tags'], WireShape.isTextList)
			&& (value['shape'] === undefined || FILE_SHAPES.includes(value['shape']))
			&& ShapeGuard.isListOf(value['subsets'], EngineVariablesGateway.isSet)
			&& WireShape.isOptional(value['varsError'], ShapeGuard.isErrorData)
			&& WireShape.isOptional(value['error'], WireShape.isEntryError);
	}

	/**
	 * Guards one set of a file.
	 *
	 * @param value - Anything.
	 * @returns `true` when it has its shape.
	 * @example
	 * EngineVariablesGateway.isSet({ index: 0.5 }); // false
	 */
	private static isSet(value: unknown): value is WireSet {
		return ShapeGuard.isRecord(value) && EngineVariablesGateway.isPosition(value['index']) && ShapeGuard.isText(value['heading'])
			&& ShapeGuard.isText(value['description']) && ShapeGuard.isListOf(value['vars'], WireShape.isVariable)
			&& WireShape.isOptional(value['varsError'], ShapeGuard.isErrorData);
	}

	/**
	 * Guards the position of a set.
	 *
	 * @param value - Anything.
	 * @returns `true` for a whole number from 0 up.
	 * @example
	 * EngineVariablesGateway.isPosition(-1); // false
	 */
	private static isPosition(value: unknown): value is number {
		return typeof value === 'number' && Number.isInteger(value) && value >= 0;
	}

	/**
	 * Guards the reply of `varsets.apply`.
	 *
	 * @param reply - Anything.
	 * @returns `true` when the values and every change have their shape.
	 * @example
	 * EngineVariablesGateway.isApplied({ values: {}, changes: [] }); // true
	 */
	private static isApplied(reply: unknown): reply is EngineResult<'varsets.apply'> {
		return ShapeGuard.isRecord(reply) && WireShape.isValueRecord(reply['values'])
			&& ShapeGuard.isListOf(reply['changes'], EngineVariablesGateway.isChange);
	}

	/**
	 * Guards one change.
	 *
	 * @param value - Anything.
	 * @returns `true` when it has its shape and a known action.
	 * @example
	 * EngineVariablesGateway.isChange({ action: 'dropped' }); // false
	 */
	private static isChange(value: unknown): value is EngineResult<'varsets.apply'>['changes'][number] {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['name']) && WireShape.isValue(value['oldValue'])
			&& WireShape.isValue(value['newValue']) && ACTIONS.includes(value['action']);
	}
}
