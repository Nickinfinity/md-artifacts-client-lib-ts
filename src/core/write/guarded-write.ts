import type { ArtifactGateway } from '../contracts/artifact-gateway.js';
import type { NoteDraft } from '../contracts/note.js';
import { EngineRequestError } from '../contracts/request-error.js';
import { NoteRef } from '../vault/note-ref.js';
import type { ConflictPrompt } from './conflict-prompt.js';
import type { ErrorReporter } from './error-reporter.js';

/**
 * How a guarded write ended. `written: false` means that the user was asked or told, so there is
 * nothing left to show. A write cut off by a `client.*` error may still have reached the disk, and so
 * may the earlier requests of a `send` that takes several.
 *
 * @example
 * const saved = await guard.run(() => client.artifacts.update(note.ref, draft), reopen);
 * if (saved.written) { ref = saved.value; }
 */
export type WriteOutcome<T> = { readonly written: true; readonly value: T } | { readonly written: false };

/**
 * One write with the answer to its failure: send, and on a conflict ask, then reload. It never sends
 * twice.
 *
 * Pattern: Template Method
 *
 * @example
 * const guard = new GuardedWrite(prompt, errors);
 */
export class GuardedWrite {
	/**
	 * Takes the two ways to reach the user.
	 *
	 * @param prompt - Asks about a file that changed or exists.
	 * @param errors - Tells about every other engine error.
	 * @example
	 * new GuardedWrite(prompt, errors);
	 */
	constructor(protected readonly prompt: ConflictPrompt, private readonly errors: ErrorReporter) {}

	/**
	 * Runs one write of any contract. On `file.conflict` it asks whether to reload; it reports every
	 * other engine error, `file.exists` too.
	 *
	 * @param send - The write, called once. It may take several requests.
	 * @param reload - Loads the file again; runs when the user asks for it, and is awaited. Without it
	 * there is nothing to offer, so a conflict is reported.
	 * @returns What the write gave, or that it was refused.
	 * @throws Whatever is no `EngineRequestError`, and what `reload` or the prompt rejects with.
	 * @example
	 * await guard.run(() => client.artifacts.delete(note.ref), refresh);
	 */
	async run<T>(send: () => Promise<T>, reload?: () => unknown): Promise<WriteOutcome<T>> {
		try {
			return { written: true, value: await send() };
		} catch (error) {
			return this.refused(error, reload);
		}
	}

	/**
	 * Answers a write that failed. Sends nothing.
	 *
	 * @param error - What it rejected with.
	 * @param reload - Loads the file again.
	 * @returns That nothing was written.
	 * @throws The error itself when the engine did not raise it.
	 * @example
	 * return this.refused(error, reload);
	 */
	protected async refused(error: unknown, reload?: () => unknown): Promise<{ readonly written: false }> {
		if (!(error instanceof EngineRequestError)) { throw error; }
		if (error.data.code !== 'file.conflict' || reload === undefined) {
			this.errors.report(error);
		} else if (await this.prompt.askReload(this.fileName(error.param('path') ?? ''))) {
			await reload();
		}
		return { written: false };
	}

	/**
	 * The last segment of a path.
	 *
	 * @param path - POSIX path.
	 * @returns The name to show.
	 * @example
	 * this.fileName('Notes/a.md'); // 'a.md'
	 */
	protected fileName(path: string): string {
		return path.slice(path.lastIndexOf('/') + 1);
	}
}

/**
 * Writes a new note, and replaces the file in its way only when the user agrees.
 *
 * Pattern: Template Method (concrete)
 *
 * @example
 * const creation = new GuardedCreate(client.artifacts, prompt, errors);
 */
export class GuardedCreate extends GuardedWrite {
	/**
	 * Takes the notes and the two ways to reach the user.
	 *
	 * @param artifacts - Writes the note.
	 * @param prompt - Asks about a file that changed or exists.
	 * @param errors - Tells about every other engine error.
	 * @example
	 * new GuardedCreate(client.artifacts, prompt, errors);
	 */
	constructor(private readonly artifacts: ArtifactGateway, prompt: ConflictPrompt, errors: ErrorReporter) {
		super(prompt, errors);
	}

	/**
	 * Creates the note. When a file is in the way it asks once, then replaces exactly the file the
	 * engine named, in the state the engine named: one that changed while the user was asked is a
	 * conflict like any other, not asked about again. Without a hash of that file, or when the
	 * engine names another file than the one asked for, it never asks.
	 *
	 * @param path - Vault-relative POSIX path.
	 * @param draft - The content.
	 * @param reload - As in `run`.
	 * @returns The note written: its path is the one of the replaced file, whose case may differ.
	 * @throws As `run`.
	 * @example
	 * const made = await creation.create('Notes/a.md', draft);
	 */
	async create(path: string, draft: NoteDraft, reload?: () => unknown): Promise<WriteOutcome<NoteRef>> {
		try {
			return { written: true, value: await this.artifacts.create(path, draft) };
		} catch (error) {
			const inTheWay = this.fileInTheWay(error, path);
			if (inTheWay === undefined) { return this.refused(error, reload); }
			if (!await this.prompt.askOverwrite(this.fileName(inTheWay.path))) { return { written: false }; }
			return this.run(() => this.artifacts.update(inTheWay, draft), reload);
		}
	}

	/**
	 * The file that stopped a create.
	 *
	 * @param error - What the create rejected with.
	 * @param path - The path asked for.
	 * @returns Its reference, or `undefined` when the error is another one, carries no hash or
	 * names another file than the one asked for.
	 * @example
	 * this.fileInTheWay(error, 'Notes/a.md')?.hash;
	 */
	private fileInTheWay(error: unknown, path: string): NoteRef | undefined {
		if (!(error instanceof EngineRequestError) || error.data.code !== 'file.exists') { return undefined; }
		const hash = error.param('actual');
		const named = error.param('path') ?? path;
		return hash && this.isSameFile(named, path) ? new NoteRef(named, hash) : undefined;
	}

	/**
	 * Says whether two paths can be one file: a disk may ignore case and the Unicode form of a name.
	 * Any other difference is another note, reached through a symbolic link for one.
	 *
	 * @param named - The path the engine named.
	 * @param asked - The path asked for.
	 * @returns `true` when they differ in nothing else.
	 * @example
	 * this.isSameFile('Notes/A.md', 'Notes/a.md'); // true
	 */
	private isSameFile(named: string, asked: string): boolean {
		return named.normalize('NFC').toLowerCase() === asked.normalize('NFC').toLowerCase();
	}
}
