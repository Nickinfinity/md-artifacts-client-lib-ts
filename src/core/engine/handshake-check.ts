import { EngineRequestError } from '../contracts/request-error.js';
import { ShapeGuard } from '../shape/shape-guard.js';
import type { InitializeResult, TypeInfo } from './ops.js';

/**
 * The protocol a client needs: the same major and at least this minor.
 *
 * Pattern: Value Object
 *
 * @example
 * const need: ProtocolRequirement = { major: 2, minMinor: 4 };
 */
export interface ProtocolRequirement { readonly major: number; readonly minMinor: number }

/**
 * What this client needs from the engine.
 *
 * @example
 * new HandshakeCheck(REQUIRED_PROTOCOL, []);
 */
export const REQUIRED_PROTOCOL: ProtocolRequirement = { major: 2, minMinor: 4 };

/** The fields read before the version is judged. */
type Header = Readonly<{ protocol: string; engine: string; types?: unknown }>;

/**
 * Accepts or refuses an `initialize` reply, which is untrusted. It owns the reply's shape.
 * Field values are not judged and nothing is repaired.
 *
 * Pattern: Specification
 *
 * @example
 * const check = new HandshakeCheck(REQUIRED_PROTOCOL, [{ type: 'Snippet', dir: 'Snippets' }]);
 * const info = check.accept(reply);
 */
export class HandshakeCheck {
	/**
	 * Takes what the client needs.
	 *
	 * @param requirement - The major and least minor.
	 * @param requiredTypes - The type and folder pairs the engine must have.
	 * @example
	 * new HandshakeCheck(REQUIRED_PROTOCOL, []);
	 */
	constructor(private readonly requirement: ProtocolRequirement, private readonly requiredTypes: readonly Pick<TypeInfo, 'type' | 'dir'>[]) {}

	/**
	 * The version to send.
	 *
	 * @returns The least version accepted.
	 * @example
	 * check.protocol; // '2.4'
	 */
	get protocol(): string {
		return `${this.requirement.major}.${this.requirement.minMinor}`;
	}

	/**
	 * Judges the reply: shape of `protocol` and `engine`, version, shape of `types`, pairs.
	 *
	 * @param reply - The engine's `result`, untrusted.
	 * @returns The same object, typed.
	 * @throws {EngineRequestError} `client.protocol` for a wrong shape; `client.incompatible` with
	 * `engine` and `protocol` for a wrong version, or with `missing` for absent pairs.
	 * @example
	 * const info = check.accept(reply);
	 */
	accept(reply: unknown): InitializeResult {
		if (!this.isHeader(reply)) {
			throw EngineRequestError.client('client.protocol');
		}
		this.requireVersion(reply);
		if (!this.isResult(reply)) {
			throw EngineRequestError.client('client.protocol');
		}
		this.requirePairs(reply.types);
		return reply;
	}

	/**
	 * Translates a rejected `initialize`. The engine's own codes stop here: none of them passes on.
	 *
	 * @param error - What the request rejected with, untrusted.
	 * @returns `client.incompatible` for a version the engine refused, with `protocol` when the
	 * engine named its own; `client.protocol` for anything else.
	 * @example
	 * throw check.refusal(error);
	 */
	refusal(error: unknown): EngineRequestError {
		if (!(error instanceof EngineRequestError) || error.data.code !== 'protocol.version_mismatch') {
			return EngineRequestError.client('client.protocol');
		}
		const { params } = error.data;
		return EngineRequestError.client('client.incompatible', Object.hasOwn(params, 'server') ? { protocol: params['server'] } : {});
	}

	/**
	 * Says whether the version can be read. `engine` goes into the log, so it may not hold a line break.
	 *
	 * @param value - The reply.
	 * @returns `true` when `protocol` is a string and `engine` a short version text.
	 * @example
	 * this.isHeader(null); // false
	 */
	private isHeader(value: unknown): value is Header {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['protocol'])
			&& ShapeGuard.isText(value['engine']) && /^[\w.+-]{1,64}$/.test(value['engine']);
	}

	/**
	 * Refuses another major, an older minor and a version that is not `digits.digits`.
	 *
	 * @param header - The reply.
	 * @example
	 * this.requireVersion({ protocol: '2.4', engine: '0.14.0' });
	 */
	private requireVersion({ protocol, engine }: Header): void {
		const parts = /^(\d{1,9})\.(\d{1,9})$/.exec(protocol);
		if (!parts || Number(parts[1]) !== this.requirement.major || Number(parts[2]) < this.requirement.minMinor) {
			throw EngineRequestError.client('client.incompatible', { engine, protocol });
		}
	}

	/**
	 * Says whether every entry of `types` is a `TypeInfo`.
	 *
	 * @param header - The reply.
	 * @returns `true` when the whole reply has its shape.
	 * @example
	 * this.isResult({ protocol: '2.4', engine: '0.14.0', types: [1] }); // false
	 */
	private isResult(header: Header): header is InitializeResult {
		return ShapeGuard.isListOf(header.types, (entry): entry is TypeInfo => this.isTypeInfo(entry));
	}

	/**
	 * Says whether an entry has the type of every field of `TypeInfo`.
	 *
	 * @param value - One entry of `types`.
	 * @returns `true` when it has.
	 * @example
	 * this.isTypeInfo(1); // false
	 */
	private isTypeInfo(value: unknown): value is TypeInfo {
		return ShapeGuard.isRecord(value)
			&& ShapeGuard.isText(value['type'])
			&& ShapeGuard.isText(value['dir'])
			&& ShapeGuard.isListOf(value['contexts'], ShapeGuard.isText)
			&& typeof value['defaultEnabled'] === 'boolean'
			&& typeof value['writesFile'] === 'boolean'
			&& typeof value['multiBlock'] === 'boolean'
			&& (value['outputNameKey'] === undefined || ShapeGuard.isText(value['outputNameKey']))
			&& (value['language'] === undefined || this.isLanguage(value['language']));
	}

	/**
	 * Says whether a value is the `language` of a type.
	 *
	 * @param value - The field, when present.
	 * @returns `true` when `mode` and `default` are strings.
	 * @example
	 * this.isLanguage('bash'); // false
	 */
	private isLanguage(value: unknown): boolean {
		return ShapeGuard.isRecord(value) && ShapeGuard.isText(value['mode']) && ShapeGuard.isText(value['default']);
	}

	/**
	 * Refuses an engine that lacks a required pair. Both fields are compared apart, so no name forges one.
	 *
	 * @param types - The engine's registry.
	 * @example
	 * this.requirePairs([]);
	 */
	private requirePairs(types: readonly TypeInfo[]): void {
		const missing = this.requiredTypes
			.filter(need => !types.some(have => have.type === need.type && have.dir === need.dir))
			.map(need => `${need.type}:${need.dir}`)
			.sort((a, b) => a.localeCompare(b));
		if (missing.length > 0) {
			throw EngineRequestError.client('client.incompatible', { missing: missing.join(',') });
		}
	}
}
