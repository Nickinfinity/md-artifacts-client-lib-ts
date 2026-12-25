import * as assert from 'node:assert';
import * as readline from 'node:readline';
import type { InitializeResult } from '../../src/core/engine/ops.js';
import { FakeEngineProcess } from '../../src/testing/fake-engine-process.js';
import { EngineFixtures } from '../support/engine-fixtures.js';

/** The fields the tests read off one reply line. */
interface Reply {
	readonly id: number | string | null;
	readonly result?: unknown;
	readonly error?: { readonly code: number; readonly data: { readonly code: string; readonly params: Record<string, string> } };
}

/**
 * Drives a fake over its pipes.
 *
 * Pattern: Facade
 *
 * @example
 * const wire = new Wire();
 */
class Wire {
	/**
	 * Takes the fake to drive.
	 *
	 * @param fake - A new one by default.
	 * @example
	 * new Wire();
	 */
	constructor(readonly fake = new FakeEngineProcess(new EngineFixtures().initializeReply())) {}

	/**
	 * Writes one line and reads the next reply.
	 *
	 * @param line - Without its `\n`.
	 * @returns The parsed reply.
	 * @example
	 * await wire.line('null');
	 */
	line(line: string): Promise<Reply> {
		return new Promise(resolve => {
			this.fake.stdout.once('data', (b: Buffer) => resolve(JSON.parse(b.toString()) as Reply));
			this.fake.stdin.write(`${line}\n`);
		});
	}

	/**
	 * Sends one request and reads its reply.
	 *
	 * @param method - The op.
	 * @param params - Its params.
	 * @param id - The request id.
	 * @returns The parsed reply.
	 * @example
	 * await wire.ask('config.get', {});
	 */
	ask(method: string, params: unknown, id = 1): Promise<Reply> {
		return this.line(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
	}

	/**
	 * Lets macrotask turns pass, so queued stream writes land.
	 *
	 * @returns After five turns.
	 * @example
	 * await wire.settle();
	 */
	async settle(): Promise<void> {
		for (let i = 0; i < 5; i++) { await new Promise(r => setImmediate(r)); }
	}
}

suite('FakeEngineProcess', () => {
	test('a request before initialize answers protocol.not_initialized', async () => {
		const reply = await new Wire().ask('config.get', {});
		assert.deepStrictEqual([reply.error?.code, reply.error?.data.code], [-32002, 'protocol.not_initialized']);
	});

	test('major mismatch answers protocol.version_mismatch {client, server}', async () => {
		const reply = await new Wire().ask('initialize', { protocol: '1.0' });
		assert.strictEqual(reply.error?.data.code, 'protocol.version_mismatch');
		assert.deepStrictEqual(reply.error.data.params, { client: '1.0', server: '2.4' });
	});

	test('initialize answers the whole handshake, once; an unset method is op.unknown', async () => {
		const wire = new Wire();
		const handshake = new EngineFixtures().initializeReply();
		assert.deepStrictEqual((await wire.ask('initialize', { protocol: '2.4' })).result as InitializeResult, handshake);
		assert.strictEqual((await wire.ask('initialize', { protocol: '2.4' }, 2)).error?.data.code, 'protocol.already_initialized');
		const unknown = await wire.ask('nope', {}, 3);
		assert.deepStrictEqual([unknown.error?.code, unknown.error?.data.params], [-32601, { name: 'nope' }]);
	});

	test('initialize without a protocol string answers op.bad_request', async () => {
		assert.strictEqual((await new Wire().ask('initialize', null)).error?.data.code, 'op.bad_request');
	});

	test('a handler error answers -32000 with its data', async () => {
		const wire = new Wire();
		await wire.ask('initialize', { protocol: '2.4' });
		wire.fake.on('a', () => ({ error: { code: 'file.conflict', params: {} } }));
		const reply = await wire.ask('a', {}, 2);
		assert.deepStrictEqual([reply.error?.code, reply.error?.data.code], [-32000, 'file.conflict']);
	});

	test('kill counts, fires onExit(null) once; crash then kill does not re-fire', () => {
		const a = new Wire().fake;
		const codes: (number | null)[] = [];
		a.onExit(c => codes.push(c));
		a.kill();
		a.kill();
		assert.deepStrictEqual([a.killed, codes], [2, [null]]);
		const b = new Wire().fake;
		const crashed: (number | null)[] = [];
		b.onExit(c => crashed.push(c));
		b.crash(7);
		b.kill();
		assert.deepStrictEqual(crashed, [7]);
	});

	test('async handler: replies keep request order, nothing leaves before release', async () => {
		const wire = new Wire();
		await wire.ask('initialize', { protocol: '2.4' });
		let release!: () => void;
		const gate = new Promise<void>(r => { release = r; });
		wire.fake.on('a', async () => { await gate; return { result: 'A' }; });
		wire.fake.on('b', () => ({ result: 'B' }));
		const lines: Reply[] = [];
		readline.createInterface({ input: wire.fake.stdout }).on('line', l => lines.push(JSON.parse(l) as Reply));
		wire.fake.stdin.write('{"jsonrpc":"2.0","id":2,"method":"a","params":{}}\n{"jsonrpc":"2.0","id":3,"method":"b","params":{}}\n');
		await wire.settle();
		assert.strictEqual(lines.length, 0, 'nothing may leave before release');
		release();
		await wire.settle();
		assert.deepStrictEqual(lines.map(l => [l.id, l.result]), [[2, 'A'], [3, 'B']]);
	});

	test('a throwing handler answers op.internal and later requests are still answered', async () => {
		const wire = new Wire();
		await wire.ask('initialize', { protocol: '2.4' });
		wire.fake.on('boom', async () => { throw new Error('x'); });
		wire.fake.on('b', () => ({ result: 'B' }));
		assert.strictEqual((await wire.ask('boom', {}, 2)).error?.data.code, 'op.internal');
		assert.strictEqual((await wire.ask('b', {}, 3)).result, 'B');
	});

	test('a raw U+2028 inside a string is one request, also across chunks', async () => {
		const wire = new Wire();
		const bytes = Buffer.from(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'x', params: { t: 'a\u2028b' } })}\n`);
		const cut = bytes.indexOf(0xe2) + 1;
		wire.fake.stdin.write(bytes.subarray(0, cut));
		wire.fake.stdin.write(bytes.subarray(cut));
		await wire.settle();
		assert.deepStrictEqual(wire.fake.received, [{ id: 1, method: 'x', params: { t: 'a\u2028b' } }]);
	});

	test('a line that is no request is refused with id null and not received', async () => {
		const wire = new Wire();
		for (const line of ['null', '[]', '{}', '{"method":5}', '{"id":null,"method":"a"}', '{"id":1.5,"method":"a"}', '{"id":-0,"method":"a"}', '{"id":{}}']) {
			const reply = await wire.line(line);
			assert.deepStrictEqual([reply.id, reply.error?.code, reply.error?.data.code], [null, -32600, 'protocol.invalid_request'], line);
		}
		assert.strictEqual((await wire.line('{')).error?.data.code, 'protocol.parse_error');
		assert.deepStrictEqual(wire.fake.received, []);
	});

	test('a valid id without a method is refused with that id', async () => {
		const wire = new Wire();
		for (const [line, id] of [['{"id":1}', 1], ['{"id":"a","method":5}', 'a']] as const) {
			const reply = await wire.line(line);
			assert.deepStrictEqual([reply.id, reply.error?.data.code], [id, 'protocol.invalid_request'], line);
		}
		assert.deepStrictEqual(wire.fake.received, []);
	});

	test('a notification is ignored: no reply, nothing runs', async () => {
		const wire = new Wire();
		const seen: unknown[] = [];
		wire.fake.stdout.on('data', d => seen.push(String(d)));
		wire.fake.on('a', () => { seen.push('ran'); return { result: 'A' }; });
		wire.fake.stdin.write('{"method":"a"}\n{"method":"initialize","params":{"protocol":"2.4"}}\n');
		await wire.settle();
		assert.deepStrictEqual([seen, wire.fake.received], [[], []]);
	});

	test('an unterminated last line is processed at EOF', async () => {
		const wire = new Wire();
		wire.fake.stdin.end('{"id":1,"method":"a"}');
		await wire.settle();
		assert.deepStrictEqual(wire.fake.received.map(r => r.method), ['a']);
	});

	test('hang with a handler pending: no reply leaves, not even a failure', async () => {
		const wire = new Wire();
		await wire.ask('initialize', { protocol: '2.4' });
		let release!: () => void;
		const gate = new Promise<void>(r => { release = r; });
		wire.fake.on('a', async () => { await gate; return { result: 'A' }; });
		wire.fake.on('boom', async () => { await gate; throw new Error('x'); });
		const seen: unknown[] = [];
		wire.fake.stdout.on('data', d => seen.push(String(d)));
		wire.fake.stdin.write('{"id":2,"method":"a"}\n{"id":3,"method":"boom"}\n{"id":4,"method":"nope"}\n');
		await wire.settle();
		wire.fake.hang();
		release();
		await wire.settle();
		assert.deepStrictEqual(seen, []);
	});

	test('a custom initialize handler answers again after a successful handshake', async () => {
		const wire = new Wire();
		await wire.ask('initialize', { protocol: '2.4' });
		wire.fake.on('initialize', () => ({ result: 'again' }));
		assert.strictEqual((await wire.ask('initialize', { protocol: '2.4' }, 2)).result, 'again');
	});

	test('after hang nothing is answered and onExit does not fire', async () => {
		const wire = new Wire();
		const seen: unknown[] = [];
		wire.fake.stdout.on('data', d => seen.push(d));
		wire.fake.onExit(c => seen.push(c));
		wire.fake.hang();
		wire.fake.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocol":"2.4"}}\n');
		await wire.settle();
		assert.deepStrictEqual(seen, []);
	});

	test('sendRaw writes the line; after crash it writes nothing', async () => {
		const fake = new Wire().fake;
		let out = '';
		fake.stdout.on('data', d => { out += String(d); });
		fake.sendRaw('junk');
		fake.crash();
		fake.sendRaw('late');
		await new Wire(fake).settle();
		assert.strictEqual(out, 'junk\n');
	});

	test('the recorded corpus is normalised and pinned', () => {
		const cases = new EngineFixtures().opCases();
		const find = (method: string, name: string) => cases.find(c => c.method === method && c.name === name);
		assert.deepStrictEqual(find('config.get', 'none')?.params, {});
		assert.ok(Array.isArray(find('artifact.read', 'array_params')?.params));
		assert.strictEqual((find('artifact.read', 'flagged')?.expect as { layout: { payload: string } }).layout.payload, 'flags');
		assert.ok(cases.every(c => c.method !== 'system.ops'));
		assert.strictEqual(cases.length, 476);
	});
});
