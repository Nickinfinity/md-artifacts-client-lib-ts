import * as assert from 'node:assert';
import { PassThrough } from 'node:stream';
import { mock } from 'node:test';
import { EngineRequestError, type EngineErrorData } from '../../src/core/contracts/request-error.js';
import { MAX_LINE_BYTES, MAX_REPLY_CHARS, NdjsonSession, REQUEST_TIMEOUT_MS } from '../../src/core/engine/ndjson-session.js';
import { MemoryLog } from '../support/memory-log.js';

/**
 * A session over a `PassThrough` pair, with what it wrote, logged and reported.
 *
 * Pattern: Facade
 *
 * @example
 * const rig = new SessionRig();
 */
class SessionRig {
	readonly stdin = new PassThrough();
	readonly stdout = new PassThrough();
	readonly log = new MemoryLog();
	readonly fatals: EngineErrorData[] = [];
	readonly session: NdjsonSession;
	private readonly chunks: Buffer[] = [];

	/**
	 * Wires the session to the pipes.
	 *
	 * @example
	 * new SessionRig();
	 */
	constructor() {
		this.stdin.on('data', (chunk: Buffer) => this.chunks.push(chunk));
		this.session = new NdjsonSession({ stdin: this.stdin, stdout: this.stdout }, this.log);
		this.session.onFatal(cause => this.fatals.push(cause));
	}

	/**
	 * Every byte the session put on stdin.
	 *
	 * @returns The text.
	 * @example
	 * rig.written;
	 */
	get written(): string {
		return Buffer.concat(this.chunks).toString('utf8');
	}

	/**
	 * Sends a request with any params.
	 *
	 * @param params - Sent as they are.
	 * @returns The reply.
	 * @example
	 * rig.call({});
	 */
	call(params: unknown = {}): Promise<unknown> {
		return this.session.request('config.get', params as never);
	}

	/**
	 * Writes one reply line.
	 *
	 * @param line - Without its `\n`.
	 * @example
	 * rig.line('{"id":1,"result":1}');
	 */
	line(line: string): void {
		this.stdout.write(`${line}\n`);
	}

	/**
	 * Lets the streams deliver.
	 *
	 * @returns After one turn of the loop.
	 * @example
	 * await rig.settle();
	 */
	settle(): Promise<void> {
		return new Promise(resolve => setImmediate(resolve));
	}
}

/**
 * The code a request rejects with.
 *
 * @param call - The request.
 * @returns The code, or why there is none.
 * @example
 * await codeOf(rig.call());
 */
const codeOf = (call: Promise<unknown>): Promise<string> =>
	call.then(() => 'resolved', (error: unknown) => error instanceof EngineRequestError ? error.data.code : 'foreign error');

/**
 * The data a request rejects with.
 *
 * @param call - The request.
 * @returns The data, or `undefined`.
 * @example
 * await dataOf(rig.call());
 */
const dataOf = (call: Promise<unknown>): Promise<EngineErrorData | undefined> =>
	call.then(() => undefined, (error: unknown) => error instanceof EngineRequestError ? error.data : undefined);

suite('NdjsonSession replies', () => {
	test('match by id, out of order', async () => {
		const rig = new SessionRig();
		const a = rig.call(), b = rig.call();
		rig.line('{"id":2,"result":"B"}');
		rig.line('{"id":1,"result":"A"}');
		assert.deepStrictEqual([await a, await b], ['A', 'B']);
	});

	test('a server notification is ignored', async () => {
		const rig = new SessionRig();
		const call = rig.call();
		rig.line('{"jsonrpc":"2.0","method":"vault.changed"}');
		rig.line('{"id":1,"result":"ok"}');
		assert.strictEqual(await call, 'ok');
		assert.deepStrictEqual(rig.fatals, []);
	});

	test('a character split over two chunks survives', async () => {
		const rig = new SessionRig();
		const call = rig.call();
		const bytes = Buffer.from('{"id":1,"result":"h\u00e9llo"}\n');
		const cut = bytes.indexOf(0xc3) + 1;
		rig.stdout.write(bytes.subarray(0, cut));
		await rig.settle();
		rig.stdout.write(bytes.subarray(cut));
		assert.strictEqual(await call, 'h\u00e9llo');
	});

	test('a raw U+2028 passes both ways', async () => {
		const rig = new SessionRig();
		const call = rig.call({ text: 'a\u2028b\u2029' });
		rig.line('{"id":1,"result":"c\u2028d\u2029"}');
		assert.strictEqual(await call, 'c\u2028d\u2029');
		assert.ok(rig.written.includes('"a\u2028b\u2029"'));
	});

	test('an engine error rejects with its data', async () => {
		const rig = new SessionRig();
		const call = rig.call();
		rig.line('{"id":1,"error":{"code":-32000,"data":{"code":"file.conflict","params":{"path":"a.md"}}}}');
		assert.deepStrictEqual(await dataOf(call), { code: 'file.conflict', params: { path: 'a.md' } });
	});

	test('bad error.data rejects that request only', async () => {
		for (const error of ['{"data":{"code":"x","params":{"p":{}}}}', '{}', 'null']) {
			const rig = new SessionRig();
			const call = rig.call(), other = rig.call();
			rig.line(`{"id":1,"error":${error}}`);
			rig.line('{"id":2,"result":2}');
			assert.strictEqual(await codeOf(call), 'client.protocol');
			assert.strictEqual(await other, 2);
			assert.deepStrictEqual(rig.fatals, []);
		}
	});

	test('initialize sends the protocol and hands the reply over unchecked', async () => {
		const rig = new SessionRig();
		const call = rig.session.initialize('2.4');
		rig.line('{"id":1,"result":5}');
		assert.strictEqual(await call, 5);
		assert.ok(rig.written.includes('"method":"initialize","params":{"protocol":"2.4"}'));
	});
});

suite('NdjsonSession death', () => {
	test('a non-JSON line kills the session and is never logged', async () => {
		const rig = new SessionRig();
		const a = rig.call(), b = rig.call();
		rig.line('not json s3cret');
		assert.deepStrictEqual([await codeOf(a), await codeOf(b)], ['client.protocol', 'client.protocol']);
		assert.deepStrictEqual(rig.fatals, [{ code: 'client.protocol', params: {} }]);
		assert.strictEqual(rig.log.lines.length, 1);
		assert.ok(!rig.log.lines.join().includes('s3cret'));
		const before = rig.written;
		assert.strictEqual(await codeOf(rig.call()), 'client.closed');
		await rig.settle();
		assert.strictEqual(rig.written, before);
	});

	const faults: Readonly<Record<string, string | Buffer>> = {
		'null': 'null\n',
		'an array': '["s3cret"]\n',
		'an unknown id': '{"id":9,"result":"s3cret"}\n',
		'a text id': '{"id":"1","result":"s3cret"}\n',
		'a null id': '{"id":null,"result":"s3cret"}\n',
		'result and error': '{"id":1,"result":"s3cret","error":{}}\n',
		'neither result nor error': '{"id":1,"s3cret":1}\n',
		'invalid UTF-8': Buffer.concat([Buffer.from('{"id":1,"result":"s3cret'), Buffer.from([0xff]), Buffer.from('"}\n')]),
		'a leading U+FEFF': '\ufeff{"id":1,"result":"s3cret"}\n',
		'a whole reply over the cap': `{"id":1,"result":"s3cret${'a'.repeat(MAX_REPLY_CHARS)}"}\n`,
		'an unterminated flood': Buffer.alloc(MAX_REPLY_CHARS + 1, 's3cret'),
	};
	for (const [name, bytes] of Object.entries(faults)) {
		test(`${name} is fatal client.protocol`, async () => {
			const rig = new SessionRig();
			const call = rig.call();
			rig.stdout.write(bytes);
			assert.strictEqual(await codeOf(call), 'client.protocol');
			assert.strictEqual(rig.fatals.length, 1);
			assert.strictEqual(rig.log.lines.length, 1);
			assert.ok(!rig.log.lines.join().includes('s3cret'));
		});
	}

	test('onFatal runs before the caller sees its rejection, every listener, dead already', async () => {
		const rig = new SessionRig();
		const order: string[] = [];
		let inside: Promise<string> | undefined;
		let before = '';
		rig.session.onFatal(() => {
			order.push('first');
			before = rig.written;
			inside = codeOf(rig.call());
		});
		rig.session.onFatal(() => order.push('second'));
		const call = rig.call().catch(() => order.push('caller'));
		rig.line('x');
		await call;
		assert.deepStrictEqual(order, ['first', 'second', 'caller']);
		assert.strictEqual(await inside, 'client.closed');
		await rig.settle();
		assert.strictEqual(rig.written, before);
	});

	const exits: Readonly<Record<string, (rig: SessionRig) => void>> = {
		'stdout ends': rig => rig.stdout.end(),
		'stdout is destroyed without an end': rig => rig.stdout.destroy(),
		'stdout fails': rig => {
			rig.stdout.on('error', () => {});
			rig.stdout.destroy(new Error('read'));
		},
	};
	for (const [name, die] of Object.entries(exits)) {
		test(`${name}: client.exited, nothing logged`, async () => {
			const rig = new SessionRig();
			const call = rig.call();
			die(rig);
			assert.strictEqual(await codeOf(call), 'client.exited');
			await rig.settle();
			assert.deepStrictEqual(rig.fatals, [{ code: 'client.exited', params: {} }]);
			assert.deepStrictEqual(rig.log.lines, []);
		});
	}

	test('a reply that arrives after stdin fails still resolves', async () => {
		const rig = new SessionRig();
		const call = codeOf(rig.call());
		rig.stdin.on('error', () => {});
		rig.stdin.destroy(new Error('EPIPE'));
		await rig.settle();
		rig.line('{"id":1,"result":1}');
		assert.strictEqual(await call, 'resolved');
		assert.deepStrictEqual(rig.fatals, []);
	});

	test('close() rejects client.closed, ends stdin and never fires onFatal', async () => {
		const rig = new SessionRig();
		const call = rig.call();
		rig.session.close();
		rig.session.close();
		assert.strictEqual(await codeOf(call), 'client.closed');
		assert.ok(rig.stdin.writableEnded);
		rig.line('x');
		rig.stdout.end();
		await rig.settle();
		assert.deepStrictEqual(rig.fatals, []);
		assert.deepStrictEqual(rig.log.lines, []);
		assert.strictEqual(await codeOf(rig.call()), 'client.closed');
	});

	const deaths: Readonly<Record<string, (rig: SessionRig) => void>> = {
		'close()': rig => rig.session.close(),
		'a fatal line': rig => rig.line('x'),
	};
	for (const [name, die] of Object.entries(deaths)) {
		test(`${name} clears every pending timer`, async () => {
			const rig = new SessionRig();
			const calls = [codeOf(rig.call()), codeOf(rig.call())];
			const clear = mock.method(globalThis, 'clearTimeout');
			try {
				die(rig);
				await Promise.all(calls);
				assert.strictEqual(clear.mock.callCount(), 2);
			} finally {
				mock.restoreAll();
			}
		});
	}

	test('no reply in time is fatal client.timeout; an answered request leaves no timer', async () => {
		mock.timers.enable({ apis: ['setTimeout'] });
		try {
			const answered = new SessionRig();
			const ok = answered.call();
			answered.line('{"id":1,"result":"ok"}');
			assert.strictEqual(await ok, 'ok');
			const rig = new SessionRig();
			const call = codeOf(rig.call());
			mock.timers.tick(REQUEST_TIMEOUT_MS - 1);
			assert.deepStrictEqual(rig.fatals, []);
			mock.timers.tick(1);
			assert.strictEqual(await call, 'client.timeout');
			assert.deepStrictEqual(rig.fatals, [{ code: 'client.timeout', params: {} }]);
			assert.deepStrictEqual(answered.fatals, []);
			assert.deepStrictEqual(rig.log.lines, []);
		} finally {
			mock.timers.reset();
		}
	});
});

suite('NdjsonSession refusals before sending', () => {
	const overhead = Buffer.byteLength(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'config.get', params: { big: '' } }));
	const tooLong = { code: 'protocol.line_too_long', params: { max: '16777216' } };

	/**
	 * Asserts a refusal that writes nothing and leaves the session alive.
	 *
	 * @param params - The refused params.
	 * @param data - The expected error.
	 * @returns When checked.
	 * @example
	 * await refuses({ a: '\ud800' }, { code: 'protocol.parse_error', params: {} });
	 */
	const refuses = async (params: unknown, data: EngineErrorData): Promise<void> => {
		const rig = new SessionRig();
		let call: Promise<unknown> | undefined;
		assert.doesNotThrow(() => { call = rig.call(params); });
		assert.deepStrictEqual(await dataOf(call ?? Promise.resolve()), data);
		await rig.settle();
		assert.strictEqual(rig.written, '');
		const next = rig.call();
		await rig.settle();
		rig.line(`{"id":${/"id":(\d+)/.exec(rig.written)?.[1]},"result":"alive"}`);
		assert.strictEqual(await next, 'alive');
	};

	test('a request of exactly MAX_LINE_BYTES is sent', async () => {
		const rig = new SessionRig();
		const call = codeOf(rig.call({ big: 'x'.repeat(MAX_LINE_BYTES - overhead) }));
		await rig.settle();
		assert.strictEqual(Buffer.byteLength(rig.written), MAX_LINE_BYTES + 1);
		rig.session.close();
		assert.strictEqual(await call, 'client.closed');
	});

	test('one byte more is refused', () => refuses({ big: 'x'.repeat(MAX_LINE_BYTES - overhead + 1) }, tooLong));

	test('too long in bytes only is refused', () => refuses({ big: '\u00e9'.repeat(MAX_LINE_BYTES / 2) }, tooLong));

	test('a RangeError while serialising is line_too_long', () =>
		refuses({ toJSON: () => { throw new RangeError('Invalid string length'); } }, tooLong));

	test('any other serialising failure is parse_error', () =>
		refuses({ big: 1n }, { code: 'protocol.parse_error', params: {} }));

	test('a lone surrogate is parse_error', async () => {
		for (const text of ['\ud83d', 'a\udc00', '\\\ud83d']) {
			await refuses({ text }, { code: 'protocol.parse_error', params: {} });
		}
	});

	test('the six typed characters and a whole pair pass', async () => {
		const rig = new SessionRig();
		const call = rig.call({ typed: '\\ud83d', pair: '\ud83d\ude00' });
		rig.line('{"id":1,"result":1}');
		assert.strictEqual(await call, 1);
	});
});
