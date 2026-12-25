import type { Kind, KindContext } from '../contracts/kind.js';
import { EngineRequestError } from '../contracts/request-error.js';
import { ShapeGuard } from '../shape/shape-guard.js';

const CONTEXTS: readonly KindContext[] = ['editor', 'terminal', 'explorer', 'all'];
const NAME_KEYS: readonly NonNullable<Kind['outputNameKey']>[] = ['target', 'extension'];
const CONTENTS: readonly Kind['content'][] = ['code', 'variables', 'other'];
const MODES: readonly NonNullable<Kind['language']>['mode'][] = ['free', 'locked', 'hidden'];

/**
 * One plain folder name: no separator, NUL or `:` (a drive or a file stream on Windows), and no
 * final dot or space, which Windows strips, so `.. ` would become `..`. It also refuses `.`, `..`
 * and the empty text. A consumer joins it into the path it creates a note at.
 */
const FOLDER_NAME = /^[^/\\\0:]*[^/\\\0:. ]$/;

/**
 * One untrusted row: the fields of a `Kind`, of which only the name is known to be a text. A `Kind`
 * is one.
 *
 * @example
 * const row: KindRow = { type: 'Invented' };
 */
export type KindRow = { readonly type: string } & { readonly [Fact in keyof Kind]?: unknown };

/**
 * The facts of each artifact type. It names none, and an unknown one has no default.
 *
 * Pattern: Registry
 *
 * @example
 * const kinds = await client.kinds();
 * kinds.get(note.type).writesFile;
 */
export class KindCatalog {
	/** The rows by name; a `Map`, so `constructor` is no type. */
	private readonly rows = new Map<string, KindRow>();

	/**
	 * Takes the rows; a row is judged when it is asked for.
	 *
	 * @param rows - One per type.
	 * @throws {EngineRequestError} `client.protocol` with `type` when two rows have one name.
	 * @example
	 * new KindCatalog(kinds);
	 */
	constructor(rows: readonly KindRow[]) {
		for (const row of rows) {
			const { type } = row;
			if (this.rows.has(type)) {
				throw EngineRequestError.client('client.protocol', { type });
			}
			this.rows.set(type, row);
		}
	}

	/**
	 * The facts of one type.
	 *
	 * @param type - Its name.
	 * @returns The facts.
	 * @throws {EngineRequestError} `client.unknown_type` with `type` when the engine has no such type;
	 * `client.protocol` with `type` when it has one that this client does not understand.
	 * @example
	 * kinds.get(note.type).multiBlock;
	 */
	get(type: string): Kind {
		const row = this.rows.get(type);
		if (!row) {
			throw EngineRequestError.client('client.unknown_type', { type });
		}
		const kind = this.judge(row);
		if (!kind) {
			throw EngineRequestError.client('client.protocol', { type });
		}
		return kind;
	}

	/**
	 * Every type this client understands. One it does not is left out, and `get` refuses it.
	 *
	 * @returns The facts, in the engine's order.
	 * @example
	 * kinds.list().map(kind => kind.type);
	 */
	list(): readonly Kind[] {
		return [...this.rows.values()].flatMap(row => this.judge(row) ?? []);
	}

	/**
	 * Judges one row, field by field. Each field is read once, so what is checked is what leaves.
	 *
	 * @param row - The untrusted row.
	 * @returns A new `Kind` of the known fields only, or `undefined` when a field is not understood.
	 * @example
	 * this.judge({ type: 'Invented' }); // undefined
	 */
	private judge(row: KindRow): Kind | undefined {
		const { type, dir, contexts, defaultEnabled, writesFile, outputNameKey, multiBlock, content, language } = row;
		if (!ShapeGuard.isText(dir) || !FOLDER_NAME.test(dir)
			|| !ShapeGuard.isListOf(contexts, (entry): entry is KindContext => this.isOneOf(entry, CONTEXTS))
			|| !ShapeGuard.isFlag(defaultEnabled) || !ShapeGuard.isFlag(writesFile) || !ShapeGuard.isFlag(multiBlock)
			|| !this.isOneOf(content, CONTENTS)
			|| !(outputNameKey === undefined || this.isOneOf(outputNameKey, NAME_KEYS))
			|| !(language === undefined || this.isLanguage(language))) {
			return undefined;
		}
		return {
			type, dir, contexts: [...contexts], defaultEnabled, writesFile, multiBlock, content,
			...(outputNameKey && { outputNameKey }),
			...(language && { language: { mode: language.mode, default: language.default } }),
		};
	}

	/**
	 * Says whether a value is the `language` of a kind.
	 *
	 * @param value - The field, when present.
	 * @returns `true` when `mode` is a known one and `default` is a text.
	 * @example
	 * this.isLanguage('bash'); // false
	 */
	private isLanguage(value: unknown): value is NonNullable<Kind['language']> {
		return ShapeGuard.isRecord(value) && this.isOneOf(value['mode'], MODES) && ShapeGuard.isText(value['default']);
	}

	/**
	 * Says whether a value is one of a closed set of words.
	 *
	 * @param value - Anything.
	 * @param words - The set.
	 * @returns `true` when the value is one of them.
	 * @example
	 * this.isOneOf('web', CONTEXTS); // false
	 */
	private isOneOf<T extends string>(value: unknown, words: readonly T[]): value is T {
		return (words as readonly unknown[]).includes(value);
	}
}
