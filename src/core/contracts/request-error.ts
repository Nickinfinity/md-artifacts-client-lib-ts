/**
 * An error as a code with string params, never prose.
 *
 * Pattern: DTO
 *
 * @example
 * const e: EngineErrorData = { code: 'client.timeout', params: {} };
 */
export interface EngineErrorData { readonly code: string; readonly params: Readonly<Record<string, string>> }

/**
 * Codes the client raises itself, beside the engine's own.
 *
 * @example
 * const c: ClientErrorCode = 'client.timeout';
 */
export type ClientErrorCode =
	| 'client.not_found' | 'client.invalid_path' | 'client.incompatible' | 'client.exited'
	| 'client.timeout' | 'client.protocol' | 'client.unavailable' | 'client.closed'
	| 'client.unknown_type';

/**
 * The only error a request rejects with. `message` is the code.
 *
 * Pattern: Value Object
 *
 * @example
 * throw EngineRequestError.client('client.timeout');
 */
export class EngineRequestError extends Error {
	/**
	 * Wraps the data.
	 *
	 * @param data - The code with its params.
	 * @example
	 * new EngineRequestError({ code: 'file.conflict', params: {} });
	 */
	constructor(readonly data: EngineErrorData) {
		super(data.code);
		this.name = 'EngineRequestError';
	}

	/**
	 * An error this client raises itself.
	 *
	 * @param code - The code.
	 * @param params - Its params.
	 * @returns The error, not thrown.
	 * @example
	 * EngineRequestError.client('client.closed').message; // 'client.closed'
	 */
	static client(code: ClientErrorCode, params: Readonly<Record<string, string>> = {}): EngineRequestError {
		return new EngineRequestError({ code, params });
	}

	/**
	 * Reads one param. Params are untrusted: a key can be missing, or be a name that every object has.
	 *
	 * @param name - The key.
	 * @returns Its text, or `undefined` when the error does not carry it.
	 * @example
	 * error.param('actual');
	 */
	param(name: string): string | undefined {
		return Object.hasOwn(this.data.params, name) ? this.data.params[name] : undefined;
	}
}
