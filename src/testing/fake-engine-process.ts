import { PassThrough } from 'node:stream';
import type { EngineErrorData } from '../core/contracts/request-error.js';
import type { InitializeResult } from '../core/engine/ops.js';
import type { EngineProcess } from '../core/engine/process.js';
import { ShapeGuard } from '../core/shape/shape-guard.js';

/**
 * One fake reply: a result or an engine error.
 *
 * @example
 * const r: FakeReply = { result: { ok: true } };
 */
export type FakeReply = { readonly result: unknown } | { readonly error: EngineErrorData };

/**
 * Answers one request, now or later; replies still leave in request order.
 *
 * @example
 * const h: FakeHandler = async () => ({ result: 'late' });
 */
export type FakeHandler = (params: unknown) => FakeReply | Promise<FakeReply>;

/**
 * One request the fake received.
 *
 * Pattern: DTO
 *
 * @example
 * const r: ReceivedRequest = { id: 1, method: 'config.get', params: {} };
 */
export interface ReceivedRequest { readonly id: number | string; readonly method: string; readonly params: unknown }

/**
 * In-process stand-in for `mda serve`: a stream peer speaking NDJSON JSON-RPC. It handshakes, refuses
 * requests before `initialize`, and answers `op.unknown` for every method not set with `on`.
 *
 * Pattern: Adapter (test double)
 *
 * @example
 * const fake = new FakeEngineProcess({ protocol: '2.4', engine: '0.14.0', types: [] });
 */
export class FakeEngineProcess implements EngineProcess {
	readonly stdin = new PassThrough();
	readonly stdout = new PassThrough();
	readonly stderr = new PassThrough();

	private readonly handlers = new Map<string, FakeHandler>();
	private readonly requests: ReceivedRequest[] = [];
	private readonly exitHandlers: ((code: number | null) => void)[] = [];
	private queue: Promise<void> = Promise.resolve();
	private partial = '';
	private initialized = false;
	private hung = false;
	private exited = false;
	private kills = 0;

	/**
	 * Starts listening on `stdin`.
	 *
	 * @param handshake - The whole `initialize` reply; its major is the one the fake accepts.
	 * @example
	 * new FakeEngineProcess({ protocol: '2.4', engine: '0.14.0', types: [] });
	 */
	constructor(private readonly handshake: InitializeResult) {
		// Not `readline`: it also breaks at U+2028, which is legal inside a JSON string.
		this.stdin.setEncoding('utf8');
		this.stdin.on('data', (chunk: string) => this.read(chunk));
		// An unterminated last line is still a line.
		this.stdin.on('end', () => this.accept(this.partial));
	}

	/**
	 * Every well-formed request, in arrival order.
	 *
	 * @returns The live list.
	 * @example
	 * fake.received.at(-1)?.method;
	 */
	get received(): readonly ReceivedRequest[] {
		return this.requests;
	}

	/**
	 * How often `kill` was called.
	 *
	 * @returns The count, calls after death included.
	 * @example
	 * fake.killed; // 0
	 */
	get killed(): number {
		return this.kills;
	}

	/**
	 * Sets the answer of one method; `initialize` can be replaced too.
	 *
	 * @param method - The op.
	 * @param handler - Receives the params untouched.
	 * @example
	 * fake.on('config.get', () => ({ result: { source: 'none' } }));
	 */
	on(method: string, handler: FakeHandler): void {
		this.handlers.set(method, handler);
	}

	/** @inheritdoc */
	onExit(handler: (code: number | null) => void): void {
		this.exitHandlers.push(handler);
	}

	/** @inheritdoc */
	kill(): void {
		this.kills++;
		this.exit(null);
	}

	/**
	 * Writes a line to `stdout` as it is, unless the process died.
	 *
	 * @param line - Without its `\n`.
	 * @example
	 * fake.sendRaw('not json');
	 */
	sendRaw(line: string): void {
		if (!this.exited) { this.stdout.write(`${line}\n`); }
	}

	/**
	 * Dies on its own.
	 *
	 * @param code - The exit code.
	 * @example
	 * fake.crash(7);
	 */
	crash(code = 1): void {
		this.exit(code);
	}

	/**
	 * Stops answering without dying.
	 *
	 * @example
	 * fake.hang();
	 */
	hang(): void {
		this.hung = true;
	}

	/**
	 * Ends `stdout` and tells the listeners, once.
	 *
	 * @param code - The exit code, `null` for a kill.
	 * @example
	 * this.exit(1);
	 */
	private exit(code: number | null): void {
		if (this.exited) { return; }
		this.exited = true;
		this.stdout.end();
		this.exitHandlers.forEach(handler => handler(code));
	}

	/**
	 * Cuts the input at `\n` and keeps the unfinished rest.
	 *
	 * @param chunk - Decoded input.
	 * @example
	 * this.read('{"id":1,"method":"a"}\n');
	 */
	private read(chunk: string): void {
		const lines = (this.partial + chunk).split('\n');
		this.partial = lines.pop() ?? '';
		lines.forEach(line => this.accept(line));
	}

	/**
	 * Records one line and queues its answer. One chain keeps the replies to requests
	 * in order, as the engine does.
	 *
	 * ponytail: a refused line is answered at once, ahead of a pending async reply; put refusals on
	 * `queue` if a test needs their order.
	 *
	 * @param line - One input line.
	 * @example
	 * this.accept('{"id":1,"method":"a"}');
	 */
	private accept(line: string): void {
		if (this.hung || this.exited || line.trim() === '') { return; }
		const request = this.parse(line);
		if (!request) { return; }
		this.requests.push(request);
		// `answer` never rejects the chain: one throwing handler must not silence every later reply.
		this.queue = this.queue
			.then(() => this.answer(request))
			.catch(() => this.fail(request.id, -32603, { code: 'op.internal', params: {} }));
	}

	/**
	 * Reads a request off a line, refuses the line with a reply, or ignores it (PROTOCOL §1).
	 *
	 * @param line - One input line.
	 * @returns The request, or `undefined` for a refused line and for a notification.
	 * @example
	 * this.parse('{"method":"a"}'); // undefined, and nothing is written
	 */
	private parse(line: string): ReceivedRequest | undefined {
		let value: unknown;
		try {
			value = JSON.parse(line);
		} catch {
			this.fail(null, -32700, { code: 'protocol.parse_error', params: {} });
			return undefined;
		}
		let echo: number | string | null = null;
		if (ShapeGuard.isRecord(value)) {
			const { id, method, params } = value;
			if (!('id' in value) && typeof method === 'string') { return undefined; }
			if (this.isId(id)) {
				if (typeof method === 'string') { return { id, method, params }; }
				echo = id;
			}
		}
		this.fail(echo, -32600, { code: 'protocol.invalid_request', params: {} });
		return undefined;
	}

	/**
	 * Says whether a value is a request id: a string, or a whole number that is not `-0`.
	 *
	 * @param id - The `id` of a message.
	 * @returns `true` when a reply echoes it.
	 * @example
	 * this.isId(1.5); // false
	 */
	private isId(id: unknown): id is number | string {
		// ponytail: `1e3` and numbers past the engine's 64-bit range pass; checking them needs the raw text.
		return typeof id === 'string' || (Number.isInteger(id) && !Object.is(id, -0));
	}

	/**
	 * Answers one request from its handler, after the handshake rules.
	 *
	 * @param request - The request.
	 * @returns When the reply is written, or dropped because the process hung or died.
	 * @example
	 * await this.answer({ id: 1, method: 'a', params: {} });
	 */
	private async answer({ id, method, params }: ReceivedRequest): Promise<void> {
		const custom = this.handlers.get(method);
		const handshaking = method === 'initialize';
		if (!handshaking && !this.initialized) { return this.fail(id, -32002, { code: 'protocol.not_initialized', params: {} }); }
		if (handshaking && this.initialized && !custom) { return this.fail(id, -32600, { code: 'protocol.already_initialized', params: {} }); }
		if (!custom && !handshaking) { return this.fail(id, -32601, { code: 'op.unknown', params: { name: method } }); }
		const reply = custom ? await custom(params) : this.initialize(params);
		if ('error' in reply) { return this.fail(id, -32000, reply.error); }
		if (handshaking) { this.initialized = true; }
		this.send({ id, result: reply.result });
	}

	/**
	 * The handshake: the same major gets the whole reply.
	 *
	 * @param params - The params of `initialize`.
	 * @returns The handshake, or why not.
	 * @example
	 * this.initialize({ protocol: '2.4' });
	 */
	private initialize(params: unknown): FakeReply {
		const client = ShapeGuard.isRecord(params) ? params['protocol'] : undefined;
		if (!ShapeGuard.isText(client)) { return { error: { code: 'op.bad_request', params: {} } }; }
		const server = this.handshake.protocol;
		if (client.split('.')[0] !== server.split('.')[0]) {
			return { error: { code: 'protocol.version_mismatch', params: { client, server } } };
		}
		return { result: this.handshake };
	}

	/**
	 * Writes an error reply.
	 *
	 * @param id - The request's, `null` when the line had none.
	 * @param code - The JSON-RPC code.
	 * @param data - The engine error.
	 * @example
	 * this.fail(1, -32601, { code: 'op.unknown', params: { name: 'x' } });
	 */
	private fail(id: number | string | null, code: number, data: EngineErrorData): void {
		this.send({ id, error: { code, message: data.code, data } });
	}

	/**
	 * Writes one JSON-RPC message, unless the process hung.
	 *
	 * @param message - All but the version field.
	 * @example
	 * this.send({ id: 1, result: {} });
	 */
	private send(message: object): void {
		if (!this.hung) { this.sendRaw(JSON.stringify({ jsonrpc: '2.0', ...message })); }
	}
}
