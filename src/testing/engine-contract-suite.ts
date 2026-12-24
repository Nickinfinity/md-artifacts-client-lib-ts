import * as assert from 'node:assert';
import type { MdaClient } from '../core/client/mda-client.js';
import type { Kind } from '../core/contracts/kind.js';
import type { Note, NoteBlock, NoteDraft } from '../core/contracts/note.js';
import { EngineRequestError } from '../core/contracts/request-error.js';
import type { NoteRef } from '../core/vault/note-ref.js';

/** Title and file name in one: an engine may bind the two, and `update` never moves a file. */
const TITLE = 'contract';

/**
 * What every engine must do for every type it lists. It names no type, and no test runner: the types
 * are known only once the engine runs, too late to register one test each.
 *
 * Pattern: Template Method
 *
 * @example
 * const checked = await new EngineContractSuite(client).run();
 */
export class EngineContractSuite {
	/**
	 * Takes a client whose vault is selected and may be written to.
	 *
	 * @param client - The client.
	 * @example
	 * new EngineContractSuite(client);
	 */
	constructor(private readonly client: MdaClient) {}

	/**
	 * Takes one note of each type through its life. Rejects at the first broken promise, naming the type.
	 *
	 * @returns The types it checked; a type whose notes this client cannot write is left out.
	 * @example
	 * assert.ok((await suite.run()).length > 0);
	 */
	async run(): Promise<readonly string[]> {
		const kinds = (await this.client.kinds()).list();
		// A kind the catalog does not understand is left out of `list`: here that is a failure.
		assert.deepStrictEqual(kinds.map(kind => kind.type).sort(), (await this.client.types.list()).map(row => row.type).sort());
		const written = kinds.filter(kind => kind.content !== 'other');
		for (const kind of written) {
			await this.life(kind).catch((cause: unknown) => { throw new Error(`contract broken for type ${kind.type}`, { cause }); });
		}
		return written.map(kind => kind.type);
	}

	/**
	 * Create, read, list, save unchanged, refuse to overwrite, update, refuse a stale write, patch, delete.
	 *
	 * @param kind - The type.
	 * @example
	 * await this.life(kind);
	 */
	private async life(kind: Kind): Promise<void> {
		const { artifacts, types } = this.client;
		await types.setEnabled(kind.type, true);
		const draft = this.draft(kind, 'first');
		const path = `${kind.dir}/${TITLE}.md`;
		const created = await artifacts.create(path, draft);
		assert.strictEqual(created.path, path);
		const first = await artifacts.read(path);
		assert.deepStrictEqual(first.ref, created);
		this.same(first, draft);
		const listed = (await artifacts.list(kind.type)).notes.find(note => note.path === path);
		assert.strictEqual(listed?.title, draft.title);
		// The hash is that of the file's bytes, so an equal one means that no byte changed.
		assert.deepStrictEqual(await artifacts.update(first.ref, first), first.ref);

		await this.refused(artifacts.create(path, this.draft(kind, 'second')), 'file.exists', { path, actual: created.hash });
		assert.deepStrictEqual(await artifacts.read(path), first);

		const next = { ...this.draft(kind, 'second'), layout: first.layout };
		const updated = await artifacts.update(first.ref, next);
		assert.notStrictEqual(updated.hash, first.ref.hash);
		const second = await artifacts.read(path);
		assert.deepStrictEqual(second.ref, updated);
		this.same(second, next);

		await this.refused(artifacts.update(first.ref, draft), 'file.conflict', { path, actual: updated.hash });
		await this.refused(artifacts.patchDescription(first.ref, 'stale'), 'file.conflict');
		await this.refused(artifacts.delete(first.ref), 'file.conflict');
		this.same(await artifacts.read(path), next);

		const coded = kind.content === 'code' ? await this.patchLastBlock(second) : updated;
		const before = await artifacts.read(path);
		const described = await artifacts.patchDescription(coded, 'patched');
		assert.deepStrictEqual(await artifacts.read(path), { ...before, ref: described, description: 'patched' });
		await artifacts.delete(described);
		await this.refused(artifacts.read(path), 'path.not_found');
		assert.ok(!(await artifacts.list(kind.type)).notes.some(note => note.path === path));
	}

	/**
	 * Changes the code of the last block, and of no other; the old reference then patches nothing.
	 *
	 * @param note - The note as read.
	 * @returns The next reference.
	 * @example
	 * await this.patchLastBlock(note);
	 */
	private async patchLastBlock({ ref, blocks }: Note): Promise<NoteRef> {
		const index = blocks.length - 1;
		const block = index === 0 ? undefined : { index, heading: blocks[index].heading };
		const next = await this.client.artifacts.patchCode(ref, 'patched', block);
		await this.refused(this.client.artifacts.patchCode(ref, 'stale', block), 'file.conflict');
		const { blocks: after } = await this.client.artifacts.read(ref.path);
		assert.deepStrictEqual(after, blocks.map((one, at) => at === index ? { ...one, code: 'patched' } : one));
		return next;
	}

	/**
	 * A draft that uses what the type can hold.
	 *
	 * @param kind - The type.
	 * @param word - Told apart from the other draft by it.
	 * @returns The draft.
	 * @example
	 * this.draft(kind, 'first');
	 */
	private draft(kind: Kind, word: string): NoteDraft {
		const headings = kind.multiBlock ? ['One', 'Two'] : [''];
		return {
			type: kind.type, title: TITLE, description: `A ${word} note`, tags: ['contract', word],
			properties: kind.outputNameKey === undefined ? {} : { [kind.outputNameKey]: word },
			blocks: headings.map(heading => this.block(kind, heading, word)),
		};
	}

	/**
	 * One block: code, or variables.
	 *
	 * @param kind - The type.
	 * @param heading - The heading.
	 * @param word - Its content.
	 * @returns The block.
	 * @example
	 * this.block(kind, 'One', 'first');
	 */
	private block(kind: Kind, heading: string, word: string): NoteBlock {
		return kind.content === 'variables'
			? { heading, description: '', language: '', code: '', variables: [{ name: 'VK-word', value: word }] }
			: { heading, description: '', language: kind.language?.default ?? '', code: `${word} <VK-word> ${heading}`.trim(), variables: [{ name: 'VK-word', value: word }] };
	}

	/**
	 * Compares a read note with what was written.
	 *
	 * @param note - The note.
	 * @param draft - The draft.
	 * @example
	 * this.same(note, draft);
	 */
	private same({ type, title, description, tags, properties, blocks }: Note, draft: NoteDraft): void {
		assert.deepStrictEqual({ type, title, description, tags, properties, blocks }, {
			type: draft.type, title: draft.title, description: draft.description, tags: draft.tags,
			properties: draft.properties, blocks: draft.blocks,
		});
	}

	/**
	 * Expects a rejection.
	 *
	 * @param call - The request.
	 * @param code - The code it must reject with.
	 * @param params - Params it must carry: the ones that this package reads.
	 * @example
	 * await this.refused(artifacts.delete(old), 'file.conflict');
	 */
	private async refused(call: Promise<unknown>, code: string, params: Readonly<Record<string, string>> = {}): Promise<void> {
		await assert.rejects(call, (error: unknown) => error instanceof EngineRequestError && error.data.code === code
			&& Object.entries(params).every(([name, value]) => error.param(name) === value));
	}
}
