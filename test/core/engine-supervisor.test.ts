import * as assert from 'node:assert';
import { setImmediate as turn } from 'node:timers/promises';
import type { EngineErrorData } from '../../src/core/contracts/request-error.js';
import type { LocateResult } from '../../src/core/engine/binary-locator.js';
import { EngineSupervisor, MAX_STDERR_CHARS } from '../../src/core/engine/engine-supervisor.js';
import { HandshakeCheck, REQUIRED_PROTOCOL } from '../../src/core/engine/handshake-check.js';
import { NodeProcessSpawner } from '../../src/core/engine/node-process-spawner.js';
import type { TypeInfo } from '../../src/core/engine/ops.js';
import type { ProcessSpawner } from '../../src/core/engine/process.js';
import { RetryPolicy } from '../../src/core/engine/retry-policy.js';
import { FakeEngineProcess, type FakeReply } from '../../src/testing/fake-engine-process.js';
import { EngineFixtures } from '../support/engine-fixtures.js';
import { FakeClock } from '../support/fake-clock.js';
import { MemoryLog } from '../support/memory-log.js';
import { Rejection } from '../support/rejection.js';

type Setup = (engine: FakeEngineProcess, index: number) => void;
interface Options {
	readonly setup?: Setup;
	readonly types?: readonly Pick<TypeInfo, 'type' | 'dir'>[];
	readonly handshake?: Parameters<EngineFixtures['initializeReply']>[0];
	readonly timeoutMs?: number;
	readonly wake?: (ms: number) => Promise<void>;
	readonly spawner?: (log: MemoryLog) => ProcessSpawner;
}

/**
 * A supervisor over fakes: one engine per spawn.
 *
 * @param options - What differs from the good engine and binary.
 * @returns The supervisor, what it spawned and logged, and shortcuts for requests.
 * @example
 * const r = rig();
 */
function rig(options: Options = {}) {
	const engines: FakeEngineProcess[] = [];
	const spawns: [string, readonly string[]][] = [];
	const log = new MemoryLog();
	const clock = new FakeClock(options.wake);
	const binary: { found: LocateResult } = { found: { kind: 'found', path: '/opt/mda' } };
	const fake: ProcessSpawner = {
		spawn: (path, args) => {
			const engine = new FakeEngineProcess(new EngineFixtures().initializeReply(options.handshake));
			engine.on('config.get', () => ({ result: { source: 'none' } }));
			engine.on('types.list', () => ({ result: { types: [] } }));
			options.setup?.(engine, engines.length);
			engines.push(engine);
			spawns.push([path, args]);
			return engine;
		},
	};
	const sup = new EngineSupervisor({
		locator: { locate: () => binary.found }, spawner: options.spawner?.(log) ?? fake, args: ['serve'],
		check: new HandshakeCheck(REQUIRED_PROTOCOL, options.types ?? []), retry: new RetryPolicy(clock), clock, log,
		timeoutMs: options.timeoutMs,
	});
	const get = (): Promise<unknown> => sup.request('config.get', {});
	const list = (): Promise<unknown> => sup.request('types.list', {});
	const code = (): Promise<string> => Rejection.code(get());
	return { sup, engines, spawns, log, clock, binary, get, list, code };
}

/**
 * Makes an engine die when asked for `method`.
 *
 * @param engine - The fake.
 * @param method - The op that kills it.
 * @param code - Its exit code.
 * @returns Nothing.
 * @example
 * crashOn(engine, 'config.get');
 */
const crashOn = (engine: FakeEngineProcess, method: string, code = 1): void =>
	engine.on(method, () => { engine.crash(code); return { result: {} }; });
/**
 * A promise that stays pending.
 *
 * @returns It never settles.
 * @example
 * new FakeClock(never);
 */
const never = (): Promise<never> => new Promise<never>(() => undefined);
/**
 * The ops an engine received.
 *
 * @param engine - The fake.
 * @returns Their names, in arrival order.
 * @example
 * methods(engine); // ['initialize']
 */
const methods = (engine: FakeEngineProcess): string[] => engine.received.map(r => r.method);
/**
 * Counts log lines.
 *
 * @param log - Where they are.
 * @param start - Their beginning.
 * @returns How many start so.
 * @example
 * count(log, 'engine failed');
 */
const count = (log: MemoryLog, start: string): number => log.lines.filter(l => l.startsWith(start)).length;

suite('EngineSupervisor', () => {
	test('no binary: client.not_found and nothing is spawned', async () => {
		const r = rig();
		r.binary.found = { kind: 'not-found' };
		assert.strictEqual(await r.code(), 'client.not_found');
		assert.strictEqual(await r.code(), 'client.not_found');
		assert.strictEqual(r.spawns.length, 0);
		assert.ok(r.log.lines.includes('engine refused (client.not_found)'));
	});

	test('a bad setting: client.invalid_path with the path, which is not logged', async () => {
		const r = rig();
		r.binary.found = { kind: 'invalid-setting', path: '/s3cret/mda' };
		assert.deepStrictEqual(await Rejection.data(r.get()), { code: 'client.invalid_path', params: { path: '/s3cret/mda' } });
		assert.strictEqual(r.spawns.length, 0);
		assert.ok(!r.log.lines.join('\n').includes('s3cret'));
	});

	test('handshake: located path, args and the protocol sent', async () => {
		const r = rig();
		await r.get();
		assert.deepStrictEqual(r.spawns, [['/opt/mda', ['serve']]]);
		assert.deepStrictEqual(r.engines[0].received[0], { id: 1, method: 'initialize', params: { protocol: '2.4' } });
		assert.strictEqual(r.sup.info?.protocol, '2.4');
	});

	const refused: [string, () => FakeReply][] = [
		['an unknown error code', () => ({ error: { code: 's3cret', params: {} } })],
		['a client.* error code', () => ({ error: { code: 'client.unavailable', params: {} } })],
		['a forged engine version', () => ({ result: new EngineFixtures().initializeReply({ engine: '1\ns3cret' }) })],
	];
	for (const [what, reply] of refused) {
		test(`handshake answered with ${what}: final client.protocol, killed once, not logged`, async () => {
			const r = rig({ setup: engine => engine.on('initialize', reply) });
			assert.strictEqual(await r.code(), 'client.protocol');
			assert.strictEqual(await r.code(), 'client.protocol');
			assert.strictEqual(r.engines.length, 1);
			assert.strictEqual(r.engines[0].killed, 1);
			assert.ok(!r.log.lines.join('\n').includes('s3cret'));
		});
	}

	test('a good reply plus a bad line in one write: client.protocol, no info, the next one spawns', async () => {
		const good = JSON.stringify({ jsonrpc: '2.0', id: 1, result: new EngineFixtures().initializeReply() });
		const r = rig({
			setup: (engine, n) => {
				if (n === 0) { engine.on('initialize', () => { engine.stdout.write(`${good}\nnot json\n`); return never(); }); }
			},
		});
		assert.strictEqual(await r.code(), 'client.protocol');
		const info = r.sup.info;
		assert.strictEqual(info, undefined);
		await r.get();
		assert.strictEqual(r.engines.length, 2);
	});

	test('registry pair missing is terminal client.incompatible; no respawn', async () => {
		const r = rig({ types: [{ type: 'Snippet', dir: 'Snippets' }, { type: 'Snippet', dir: 'Snips' }] });
		const data = await Rejection.data(r.get());
		assert.strictEqual(data?.code, 'client.incompatible');
		assert.strictEqual(data.params['missing'], 'Snippet:Snips');
		assert.strictEqual(await r.code(), 'client.incompatible');
		assert.strictEqual(r.engines.length, 1);
		assert.strictEqual(r.engines[0].killed, 1);
	});

	test('different-major engine is incompatible; no respawn', async () => {
		const r = rig({ handshake: { protocol: '3.0' } });
		const data = await Rejection.data(r.get());
		assert.deepStrictEqual(data, { code: 'client.incompatible', params: { protocol: '3.0' } });
		assert.strictEqual(await r.code(), 'client.incompatible');
		assert.strictEqual(r.engines.length, 1);
		assert.strictEqual(r.engines[0].killed, 1);
	});

	test('initialize result with major 3 is incompatible{engine, protocol}', async () => {
		const r = rig({ setup: engine => engine.on('initialize', () => ({ result: { protocol: '3.0', engine: '9', types: [] } })) });
		const data: EngineErrorData | undefined = await Rejection.data(r.get());
		assert.deepStrictEqual(data, { code: 'client.incompatible', params: { engine: '9', protocol: '3.0' } });
		assert.strictEqual(r.engines[0].killed, 1);
	});

	test('malformed types list is terminal client.protocol', async () => {
		const r = rig({ setup: e => e.on('initialize', () => ({ result: { protocol: '2.4', engine: '1', types: [{ type: 1 }] } })) });
		assert.strictEqual(await r.code(), 'client.protocol');
		assert.strictEqual(await r.code(), 'client.protocol');
		assert.strictEqual(r.engines.length, 1);
		assert.strictEqual(r.engines[0].killed, 1);
	});

	test('concurrent first requests share one spawn', async () => {
		const r = rig();
		await Promise.all([r.get(), r.get()]);
		assert.strictEqual(r.engines.length, 1);
		assert.ok(r.log.lines.includes('engine 0.14.0, protocol 2.4'));
	});

	test('crash mid-request rejects client.exited; next request respawns after sleep(0)', async () => {
		const r = rig({ setup: (engine, n) => { if (n === 0) { crashOn(engine, 'config.get', 7); } } });
		assert.strictEqual(await r.code(), 'client.exited');
		await r.get();
		assert.strictEqual(r.engines.length, 2);
		assert.deepStrictEqual(r.clock.sleeps, [0]);
		assert.ok(r.log.lines.includes('engine exited (code 7)'));
	});

	test('non-JSON line kills the process, rejects client.protocol, next request respawns', async () => {
		const r = rig({
			setup: (engine, n) => {
				if (n === 0) { engine.on('config.get', () => { engine.sendRaw('not json'); return { result: {} }; }); }
			},
		});
		assert.strictEqual(await r.code(), 'client.protocol');
		assert.strictEqual(r.engines[0].killed, 1);
		await r.get();
		assert.strictEqual(r.engines.length, 2);
	});

	test('engine-sent client.* codes are per-request data, not supervisor state', async () => {
		const cases: EngineErrorData[] = [{ code: 'client.unavailable', params: {} }, { code: 'client.incompatible', params: { missing: 'X:y' } }];
		for (const data of cases) {
			let first = true;
			const r = rig({
				setup: engine => engine.on('config.get', () => {
					if (!first) { return { result: {} }; }
					first = false;
					return { error: data };
				}),
			});
			assert.strictEqual(await r.code(), data.code);
			await r.get();
			assert.strictEqual(r.engines.length, 1);
			assert.deepStrictEqual(r.clock.sleeps, []);
		}
	});

	test('a reply printed before the death still arrives', async () => {
		let failures: number | undefined;
		const r = rig({
			setup: engine => engine.on('config.get', () => {
				engine.stdout.pause();
				engine.sendRaw(JSON.stringify({ jsonrpc: '2.0', id: 2, result: 'late' }));
				engine.crash();
				void turn().then(() => {
					failures = count(r.log, 'engine failed');
					engine.stdout.resume();
				});
				return { result: {} };
			}),
		});
		assert.strictEqual(await r.get(), 'late');
		assert.strictEqual(failures, 0);
	});

	test('a real spawner refusing a relative path: client.exited four times, then client.unavailable', async () => {
		const r = rig({ spawner: log => new NodeProcessSpawner(log) });
		r.binary.found = { kind: 'found', path: 'mda' };
		for (let i = 0; i < 4; i++) { assert.strictEqual(await r.code(), 'client.exited'); }
		assert.strictEqual(await r.code(), 'client.unavailable');
	});

	test('a crash inside initialize rejects all waiting, logs one failure and ends stdin', async () => {
		const r = rig({ setup: engine => crashOn(engine, 'initialize') });
		assert.deepStrictEqual(await Promise.all([r.code(), r.code()]), ['client.exited', 'client.exited']);
		assert.strictEqual(count(r.log, 'engine failed'), 1);
		assert.strictEqual(r.engines[0].stdin.writableEnded, true);
	});

	test('five requests on engines that crash in the handshake', async () => {
		const r = rig({ setup: engine => crashOn(engine, 'initialize') });
		const seen: [string, number][] = [];
		for (let i = 0; i < 5; i++) { seen.push([await r.code(), r.engines.length]); }
		assert.deepStrictEqual(seen, [
			['client.exited', 1], ['client.exited', 2], ['client.exited', 3], ['client.exited', 4], ['client.unavailable', 4],
		]);
		assert.deepStrictEqual(r.clock.sleeps, [0, 1000, 5000]);
	});

	test('a hang in the handshake: client.timeout, killed before the failure is logged', async () => {
		const r = rig({ timeoutMs: 20, setup: engine => engine.hang() });
		const write = r.log.write.bind(r.log);
		let killed: number | undefined;
		r.log.write = line => {
			if (line === 'engine failed (client.timeout)') { killed = r.engines[0].killed; }
			write(line);
		};
		assert.strictEqual(await r.code(), 'client.timeout');
		assert.strictEqual(killed, 1);
		assert.strictEqual(r.engines[0].killed, 1);
	});

	test('requests arrive in call order, on a cold start and after a backoff', async () => {
		const r = rig();
		await Promise.all([r.get(), r.list()]);
		assert.deepStrictEqual(methods(r.engines[0]), ['initialize', 'config.get', 'types.list']);
		r.engines[0].crash();
		await turn();
		await Promise.all([r.get(), r.list()]);
		assert.deepStrictEqual(methods(r.engines[1]), ['initialize', 'config.get', 'types.list']);
		assert.deepStrictEqual(r.clock.sleeps, [0]);
	});

	test('not found, restart, found: the next request spawns the new path', async () => {
		const r = rig();
		r.binary.found = { kind: 'not-found' };
		assert.strictEqual(await r.code(), 'client.not_found');
		r.binary.found = { kind: 'found', path: '/new/mda' };
		r.sup.restart();
		await r.get();
		assert.deepStrictEqual(r.spawns.map(s => s[0]), ['/new/mda']);
	});

	test('info outlives a death and restart()', async () => {
		const r = rig();
		await r.get();
		r.engines[0].crash();
		await turn();
		assert.strictEqual(r.sup.info?.protocol, '2.4');
		r.sup.restart();
		assert.strictEqual(r.sup.info?.protocol, '2.4');
	});

	test('failures older than the window do not slow a start', async () => {
		const r = rig({ setup: (engine, n) => { if (n < 2) { crashOn(engine, 'config.get'); } } });
		await r.code();
		await r.code();
		r.clock.time = 60_000;
		await r.get();
		assert.deepStrictEqual(r.clock.sleeps, [0, 0]);
	});

	test('four deaths, restart(), two more: the failures are forgotten', async () => {
		const r = rig({ setup: engine => crashOn(engine, 'config.get') });
		for (let i = 0; i < 4; i++) { assert.strictEqual(await r.code(), 'client.exited'); }
		assert.strictEqual(await r.code(), 'client.unavailable');
		r.sup.restart();
		await r.code();
		await r.code();
		assert.strictEqual(r.engines.length, 6);
		assert.deepStrictEqual(r.clock.sleeps, [0, 1000, 5000, 0]);
	});

	test('a retry from a catch gets a new engine', async () => {
		const r = rig({ setup: (engine, n) => { if (n === 0) { crashOn(engine, 'config.get'); } } });
		assert.deepStrictEqual(await r.get().catch(() => r.get()), { source: 'none' });
		assert.strictEqual(r.engines.length, 2);
	});

	test('dispose() during a start: client.closed, killed once, stdin ended', async () => {
		const r = rig();
		const call = r.code();
		r.sup.dispose();
		assert.strictEqual(await call, 'client.closed');
		await turn();
		assert.strictEqual(r.engines[0].killed, 1);
		assert.strictEqual(r.engines[0].stdin.writableEnded, true);
	});

	test('a handshake reply that lands after dispose() changes nothing', async () => {
		const r = rig();
		const call = r.code();
		// Added after the session's own listener: the reply is taken, its callback has not run.
		r.engines[0].stdout.on('data', () => r.sup.dispose());
		assert.strictEqual(await call, 'client.closed');
		await turn();
		const info = r.sup.info;
		assert.strictEqual(info, undefined);
		assert.strictEqual(count(r.log, 'engine 0.14.0'), 0);
		assert.strictEqual(await r.code(), 'client.closed');
		assert.strictEqual(r.engines.length, 1);
	});

	test('restart() during a start: the first engine is killed, not counted; the second answers all', async () => {
		const r = rig();
		const calls = Promise.all([r.get(), r.get()]);
		r.sup.restart();
		assert.deepStrictEqual(await calls, [{ source: 'none' }, { source: 'none' }]);
		assert.strictEqual(r.engines.length, 2);
		assert.strictEqual(r.engines[0].killed, 1);
		assert.deepStrictEqual(methods(r.engines[1]), ['initialize', 'config.get', 'config.get']);
		r.engines[1].crash();
		await turn();
		await r.get();
		assert.deepStrictEqual(r.clock.sleeps, [0]);
	});

	test('restart() when ready closes the sent request and spawns without a sleep', async () => {
		const r = rig({ setup: (engine, n) => { if (n === 0) { engine.on('types.list', never); } } });
		await r.get();
		const sent = Rejection.code(r.list());
		r.sup.restart();
		assert.strictEqual(await sent, 'client.closed');
		assert.strictEqual(r.engines[0].stdin.writableEnded, true);
		await r.get();
		assert.strictEqual(r.engines.length, 2);
		assert.deepStrictEqual(r.clock.sleeps, []);
	});

	test('dispose() and restart() during a backoff do not wait for the sleep', async () => {
		for (const end of ['dispose', 'restart'] as const) {
			const r = rig({ wake: never, setup: (engine, n) => { if (n === 0) { crashOn(engine, 'config.get'); } } });
			await r.code();
			const calls = Promise.all([r.code(), r.code()]);
			r.sup[end]();
			const expected = end === 'dispose' ? 'client.closed' : 'resolved';
			assert.deepStrictEqual(await calls, [expected, expected]);
		}
	});

	test('a sleep that ends after dispose() spawns nothing', async () => {
		let wake = (): void => undefined;
		const r = rig({
			wake: () => new Promise<void>(resolve => { wake = resolve; }),
			setup: engine => crashOn(engine, 'config.get'),
		});
		await r.code();
		const call = r.code();
		r.sup.dispose();
		wake();
		assert.strictEqual(await call, 'client.closed');
		await turn();
		assert.strictEqual(r.engines.length, 1);
	});

	test('dispose() when ready ends stdin, kills nothing and is final', async () => {
		const r = rig();
		await r.get();
		r.sup.dispose();
		assert.strictEqual(r.engines[0].stdin.writableEnded, true);
		r.sup.dispose();
		r.sup.restart();
		assert.strictEqual(await r.code(), 'client.closed');
		assert.strictEqual(r.engines.length, 1);
		assert.strictEqual(r.engines[0].killed, 0);
	});

	test('stderr: a character split over two chunks stays whole', async () => {
		const r = rig();
		await r.get();
		const bytes = Buffer.from('é one\n');
		r.engines[0].stderr.write(bytes.subarray(0, 1));
		r.engines[0].stderr.write(bytes.subarray(1));
		await turn();
		assert.ok(r.log.lines.includes('mda: é one'));
	});

	test('stderr: an endless line is dropped with one fixed line', async () => {
		const r = rig();
		await r.get();
		r.engines[0].stderr.write('x'.repeat(MAX_STDERR_CHARS + 1));
		r.engines[0].stderr.write('next\n');
		await turn();
		assert.deepStrictEqual(r.log.lines.slice(1), ['engine stderr line too long, dropped', 'mda: next']);
	});

	test('stderr: the unfinished line of a dead engine does not join the next one', async () => {
		const r = rig();
		await r.get();
		r.engines[0].stderr.write('half');
		await turn();
		r.engines[0].crash();
		await turn();
		await r.get();
		r.engines[1].stderr.write('one\n');
		await turn();
		assert.ok(r.log.lines.includes('mda: one'));
	});
});
