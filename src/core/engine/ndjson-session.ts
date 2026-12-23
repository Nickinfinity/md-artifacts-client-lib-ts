import type { LogSink } from '../contracts/log-sink.js';
import { EngineRequestError, type EngineErrorData } from '../contracts/request-error.js';
import { ShapeGuard } from '../shape/shape-guard.js';
import type { EngineClient } from './engine-client.js';
import { LineSplitter } from './line-splitter.js';
import type { EngineMethod, EngineParams } from './ops.js';
import type { EngineStreams } from './process.js';

/**
 * Longest request line the engine accepts, in bytes, without its `\n` (PROTOCOL §1).
 *
 * @example
 * Buffer.byteLength(line) <= MAX_LINE_BYTES;
 */
export const MAX_LINE_BYTES = 16_777_216;

/**
 * Longest reply line read, in characters; V8 throws near 2 ** 29.
 *
 * @example
 * line.length <= MAX_REPLY_CHARS;
 */
export const MAX_REPLY_CHARS = 67_108_864;

/**
 * How long a request waits for its reply, from send.
 *
 * @example
 * new NdjsonSession(proc, log, REQUEST_TIMEOUT_MS);
 */
export const REQUEST_TIMEOUT_MS = 30_000;

/** A JSON escape of a lone surrogate; the look-behind lets the six typed characters pass. */
const LONE_SURROGATE = /(?<!\\)(?:\\\\)*\\ud[89a-f]/;

/**
 * A request that waits for its reply.
 *
 * Pattern: DTO
 *
 * @example
 * const p: Pending = { resolve, reject, timer };
 */
interface Pending {
	readonly resolve: (result: unknown) => void;
	readonly reject: (error: EngineRequestError) => void;
	readonly timer: NodeJS.Timeout;
}

/**
 * NDJSON JSON-RPC over the engine's stdio (PROTOCOL §1). Ids are integers from 1; replies match by id in
 * any order. Anything malformed is fatal: the session dies, pending requests reject and `onFatal` fires.
 * It checks the envelope only, never a result, and never logs text of a line.
 *
 * Pattern: Adapter
 *
 * @example
 * const session = new NdjsonSession(proc, log);
 * await session.initialize('2.4');
 */
export class NdjsonSession implements EngineClient {
	private nextId = 1;
	private dead = false;
	private readonly pending = new Map<number, Pending>();
	private readonly fatalHandlers: ((cause: EngineErrorData) => void)[] = [];
	private readonly splitter = new LineSplitter();
	// `ignoreBOM` keeps a U+FEFF in the text, where `JSON.parse` refuses it.
	private readonly decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

	/**
	 * Starts reading `stdout`.
	 *
	 * @param streams - The engine's pipes; `stdout` must have no encoding set. Their owner listens for `error`.
	 * @param log - Receives one fixed reason per protocol fault.
	 * @param timeoutMs - Per request, from send.
	 * @example
	 * new NdjsonSession(proc, log, 5000);
	 */
	constructor(
		private readonly streams: EngineStreams,
		private readonly log: LogSink,
		private readonly timeoutMs: number = REQUEST_TIMEOUT_MS,
	) {
		streams.stdout.on('data', (chunk: Buffer) => this.read(chunk));
		streams.stdout.on('end', () => this.exited());
		streams.stdout.on('close', () => this.exited());
	}

	/**
	 * Sends the handshake request.
	 *
	 * @param protocol - Protocol version the client speaks.
	 * @returns The reply, untrusted: the caller checks it. Rejects only with `EngineRequestError`.
	 * @example
	 * await session.initialize('2.4');
	 */
	initialize(protocol: string): Promise<unknown> {
		return this.send('initialize', { protocol });
	}

	/** @inheritdoc */
	request<M extends EngineMethod>(method: M, params: EngineParams<M>): Promise<unknown> {
		return this.send(method, params);
	}

	/**
	 * Registers a listener for the fatal death. Listeners add up. Each is called at most once, before any
	 * caller sees its rejection, never after `close()`. One added after the death is not called.
	 *
	 * @param handler - Receives the `client.*` error.
	 * @example
	 * session.onFatal(cause => process.kill());
	 */
	onFatal(handler: (cause: EngineErrorData) => void): void {
		this.fatalHandlers.push(handler);
	}

	/**
	 * Ends `stdin`, on which the engine exits, and rejects pending requests with `client.closed`. Does
	 * nothing on a dead session.
	 *
	 * @example
	 * session.close();
	 */
	close(): void {
		if (this.dead) { return; }
		this.dead = true;
		this.rejectAll({ code: 'client.closed', params: {} });
		this.streams.stdin.end();
	}

	/**
	 * Writes one request line, or refuses it without writing.
	 *
	 * @param method - The op.
	 * @param params - Its params.
	 * @returns The `result` of the reply.
	 * @example
	 * this.send('initialize', { protocol: '2.4' });
	 */
	private send(method: string, params: unknown): Promise<unknown> {
		if (this.dead) { return Promise.reject(EngineRequestError.client('client.closed')); }
		const id = this.nextId++;
		let line: string;
		try {
			line = this.serialise(id, method, params);
		} catch (error) {
			return Promise.reject(error);
		}
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => this.fatal({ code: 'client.timeout', params: {} }), this.timeoutMs);
			this.pending.set(id, { resolve, reject, timer });
			this.streams.stdin.write(`${line}\n`);
		});
	}

	/**
	 * Builds a request line the engine will take.
	 *
	 * @param id - The request id.
	 * @param method - The op.
	 * @param params - Its params.
	 * @returns The line, without its `\n`.
	 * @throws EngineRequestError `protocol.line_too_long` or `protocol.parse_error`.
	 * @example
	 * this.serialise(1, 'config.get', {});
	 */
	private serialise(id: number, method: string, params: unknown): string {
		let line: string;
		try {
			line = JSON.stringify({ jsonrpc: '2.0', id, method, params });
		} catch (error) {
			if (error instanceof RangeError) { throw this.tooLong(); }
			throw new EngineRequestError({ code: 'protocol.parse_error', params: {} });
		}
		if (Buffer.byteLength(line) > MAX_LINE_BYTES) { throw this.tooLong(); }
		if (LONE_SURROGATE.test(line)) { throw new EngineRequestError({ code: 'protocol.parse_error', params: {} }); }
		return line;
	}

	/**
	 * The engine's own refusal of a line over its cap, raised before it is sent.
	 *
	 * @returns The error, not thrown.
	 * @example
	 * throw this.tooLong();
	 */
	private tooLong(): EngineRequestError {
		return new EngineRequestError({ code: 'protocol.line_too_long', params: { max: String(MAX_LINE_BYTES) } });
	}

	/**
	 * Decodes a chunk and handles the lines it finished.
	 *
	 * @param chunk - Bytes of `stdout`.
	 * @example
	 * this.read(Buffer.from('{"id":1,"result":1}\n'));
	 */
	private read(chunk: Buffer): void {
		if (this.dead) { return; }
		let text: string;
		try {
			text = this.decoder.decode(chunk, { stream: true });
		} catch {
			return this.fault('reply is not UTF-8');
		}
		for (const line of this.splitter.push(text)) { this.accept(line); }
		if (this.splitter.pending > MAX_REPLY_CHARS) { this.fault('reply line too long'); }
	}

	/**
	 * Settles the request one reply line answers.
	 *
	 * @param line - One line, untrusted.
	 * @example
	 * this.accept('{"id":1,"result":1}');
	 */
	private accept(line: string): void {
		if (this.dead) { return; }
		if (line.length > MAX_REPLY_CHARS) { return this.fault('reply line too long'); }
		let message: unknown;
		try {
			message = JSON.parse(line);
		} catch {
			return this.fault('reply is not JSON');
		}
		if (!ShapeGuard.isRecord(message)) { return this.fault('reply is not an object'); }
		// A server notification (PROTOCOL §8).
		if (!('id' in message) && ShapeGuard.isText(message['method'])) { return; }
		const id = message['id'];
		if (typeof id !== 'number') { return this.fault('reply has a bad envelope'); }
		const waiting = this.pending.get(id);
		if (!waiting || ('result' in message) === ('error' in message)) { return this.fault('reply has a bad envelope'); }
		this.pending.delete(id);
		clearTimeout(waiting.timer);
		if ('result' in message) { return waiting.resolve(message['result']); }
		const error = message['error'];
		const data = ShapeGuard.isRecord(error) ? error['data'] : undefined;
		waiting.reject(ShapeGuard.isErrorData(data) ? new EngineRequestError(data) : EngineRequestError.client('client.protocol'));
	}

	/**
	 * Logs why the engine's output is refused, then dies.
	 *
	 * @param reason - A fixed text, never one of the line.
	 * @example
	 * this.fault('reply is not JSON');
	 */
	private fault(reason: string): void {
		this.log.write(`engine protocol fault: ${reason}`);
		this.fatal({ code: 'client.protocol', params: {} });
	}

	/**
	 * Dies because `stdout` ended.
	 *
	 * @example
	 * this.exited();
	 */
	private exited(): void {
		this.fatal({ code: 'client.exited', params: {} });
	}

	/**
	 * Dies once: rejects what waits, then tells the listeners. No caller runs before this returns.
	 *
	 * @param cause - Why.
	 * @example
	 * this.fatal({ code: 'client.timeout', params: {} });
	 */
	private fatal(cause: EngineErrorData): void {
		if (this.dead) { return; }
		this.dead = true;
		this.rejectAll(cause);
		for (const handler of this.fatalHandlers) { handler(cause); }
	}

	/**
	 * Rejects every pending request and drops its timer, which would keep the process alive.
	 *
	 * @param cause - The error each gets.
	 * @example
	 * this.rejectAll({ code: 'client.closed', params: {} });
	 */
	private rejectAll(cause: EngineErrorData): void {
		for (const waiting of this.pending.values()) {
			clearTimeout(waiting.timer);
			waiting.reject(new EngineRequestError(cause));
		}
		this.pending.clear();
	}
}
