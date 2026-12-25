import { EngineRequestError } from '../contracts/request-error.js';
import { ShapeGuard } from '../shape/shape-guard.js';
import type { InitializeResult, TypeRow } from './ops.js';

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
 * Accepts or refuses an `initialize` reply, which is untrusted. It owns the shape of the
 * reply, but for the facts of a type. Field values are not judged and nothing is repaired.
 *
 * Pattern: Specification
 *
 * @example
 * const check = new HandshakeCheck(REQUIRED_PROTOCOL, ['Snippet']);
 * const info = check.accept(reply);
 */
export class HandshakeCheck {
	/**
	 * Takes what the client needs.
	 *
	 * @param requirement - The major and least minor.
	 * @param requiredTypes - The names of the types the engine must have.
	 * @example
	 * new HandshakeCheck(REQUIRED_PROTOCOL, []);
	 */
	constructor(private readonly requirement: ProtocolRequirement, private readonly requiredTypes: readonly string[]) {}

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
	 * Judges the reply: shape of `protocol` and `engine`, version, shape of `types`, required types.
	 *
	 * @param reply - The engine's `result`, untrusted.
	 * @returns The same object, typed.
	 * @throws {EngineRequestError} `client.protocol` for a wrong shape; `client.incompatible` with
	 * `engine` and `protocol` for a wrong version, or with `missing` for absent types.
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
		this.requireTypes(reply.types);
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
	 * Says whether every entry of `types` names a type. What else it holds is judged by `KindCatalog`,
	 * which refuses one type and keeps the others.
	 *
	 * @param header - The reply.
	 * @returns `true` when the whole reply has its shape.
	 * @example
	 * this.isResult({ protocol: '2.4', engine: '0.14.0', types: [1] }); // false
	 */
	private isResult(header: Header): header is InitializeResult {
		return ShapeGuard.isListOf(header.types, (entry): entry is TypeRow => ShapeGuard.isRecord(entry) && ShapeGuard.isText(entry['type']));
	}

	/**
	 * Refuses an engine that lacks a required type.
	 *
	 * @param types - The engine's registry.
	 * @example
	 * this.requireTypes([]);
	 */
	private requireTypes(types: readonly TypeRow[]): void {
		const missing = this.requiredTypes.filter(name => !types.some(({ type }) => type === name)).sort((a, b) => a.localeCompare(b));
		if (missing.length > 0) {
			throw EngineRequestError.client('client.incompatible', { missing: missing.join(',') });
		}
	}
}
