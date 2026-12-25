import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { mock } from 'node:test';
// Not `import * as`: that may be a copy, which the spawner does not call through.
import childProcess = require('node:child_process');
import * as spawnerModule from '../../src/core/engine/node-process-spawner.js';
import type { EngineProcess } from '../../src/core/engine/process.js';
import { MemoryLog } from '../support/memory-log.js';
import { TempFolder } from '../support/temp-folder.js';

/**
 * Collects what one engine process does.
 *
 * Pattern: Observer
 *
 * @example
 * const run = new Run(spawner.spawn(process.execPath, [script]));
 */
class Run {
	readonly codes: (number | null)[] = [];
	out = '';
	readonly exited: Promise<void>;
	readonly drained: Promise<unknown>;

	/**
	 * Listens in the tick of the spawn.
	 *
	 * @param proc - The process to watch.
	 * @example
	 * new Run(proc);
	 */
	constructor(readonly proc: EngineProcess) {
		this.exited = new Promise(resolve => proc.onExit(code => {
			this.codes.push(code);
			resolve();
		}));
		proc.stdout.on('data', chunk => { this.out += String(chunk); });
		this.drained = new Promise(resolve => proc.stdout.on('end', resolve));
	}
}

/**
 * Waits a moment, for what must not happen.
 *
 * @param ms - How long.
 * @returns Resolves after the wait.
 * @example
 * await sleep(50);
 */
const sleep = (ms = 50): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Makes an error as Node does, with a code and a message that must not reach the log.
 *
 * @param code - The error code.
 * @returns The error.
 * @example
 * nodeError('EPIPE');
 */
const nodeError = (code: string): Error => Object.assign(new Error('s3cret'), { code });

suite('NodeProcessSpawner', () => {
	let folder: TempFolder;
	let log: MemoryLog;
	let runs: Run[];

	setup(() => {
		folder = new TempFolder();
		log = new MemoryLog();
		runs = [];
	});

	teardown(() => {
		mock.restoreAll();
		runs.forEach(run => run.proc.kill());
		folder.remove();
	});

	/**
	 * Spawns and watches; `teardown` kills it.
	 *
	 * @param binPath - What to spawn.
	 * @param args - Its argv.
	 * @returns The watched process.
	 * @example
	 * start(process.execPath, []);
	 */
	const start = (binPath: string, args: readonly string[] = []): Run => {
		const run = new Run(new spawnerModule.NodeProcessSpawner(log).spawn(binPath, args));
		runs.push(run);
		return run;
	};

	/**
	 * Runs a script under Node. It ends itself within 5 s.
	 *
	 * @param body - The script.
	 * @param args - Its arguments.
	 * @returns The watched process.
	 * @example
	 * script('process.exit(7)');
	 */
	const script = (body: string, args: readonly string[] = []): Run => {
		const file = folder.write('child.js', `setTimeout(() => process.exit(1), 5000).unref();\n${body}\n`);
		return start(process.execPath, [file, ...args]);
	};

	test('exports the spawner only', () => {
		assert.deepStrictEqual(Object.keys(spawnerModule), ['NodeProcessSpawner']);
	});

	test('no shell reads the argv, and the exit code arrives', async () => {
		const marker = path.join(folder.root, 'x');
		const text = `$(touch ${marker})`;
		const run = script('process.stdout.write(process.argv[2]); process.exitCode = 7;', [text]);
		await Promise.all([run.exited, run.drained]);
		assert.strictEqual(run.out, text);
		assert.strictEqual(fs.existsSync(marker), false);
		assert.deepStrictEqual(run.codes, [7]);
		assert.deepStrictEqual(log.lines, []);
	});

	/**
	 * A start that must fail: what to spawn and what the log must not hold.
	 *
	 * @returns The cases; the temporary folder exists when this is asked.
	 * @example
	 * failures().length;
	 */
	const failures = (): { name: string; binPath: string; hidden?: string }[] => {
		const missing = path.join(folder.root, 'missing');
		const noShebang = folder.write('text', 'hello\n', 0o755);
		const nul = `${folder.root}/a\0b`;
		const real = path.relative(process.cwd(), process.execPath);
		return [
			{ name: 'missing', binPath: missing, hidden: missing },
			// On Linux `execvp` runs it with /bin/sh.
			...(process.platform === 'darwin' ? [{ name: 'no shebang', binPath: noShebang, hidden: noShebang }] : []),
			{ name: 'line break', binPath: `${folder.root}/a\nb`, hidden: folder.root },
			{ name: 'not a folder', binPath: '/etc/hosts/mda', hidden: '/etc/hosts' },
			{ name: 'NUL', binPath: nul, hidden: `${folder.root}/a` },
			{ name: 'empty', binPath: '' },
			{ name: 'bare name', binPath: 'mda' },
			{ name: 'dot relative', binPath: './mda', hidden: './mda' },
			{ name: 'relative real binary', binPath: real, hidden: real },
		];
	};

	test('every failed start is one onExit(null) and one log line without the path', async () => {
		for (const { name, binPath, hidden } of failures()) {
			log.lines.length = 0;
			const run = start(binPath, ['serve']);
			assert.deepStrictEqual(run.codes, [], `${name}: after spawn returned`);
			await run.exited;
			await sleep(20);
			assert.deepStrictEqual(run.codes, [null], name);
			assert.strictEqual(log.lines.length, 1, name);
			assert.ok(!/[\r\n]/.test(log.lines[0]), name);
			assert.ok(hidden === undefined || !log.lines[0].includes(hidden), `${name}: ${log.lines[0]}`);
			assert.doesNotThrow(() => {
				run.proc.stdin.write('x\n');
				run.proc.kill();
			}, name);
		}
	});

	test('a relative path never reaches spawn', async () => {
		const spawn = mock.method(childProcess, 'spawn');
		await start(path.relative(process.cwd(), process.execPath)).exited;
		assert.strictEqual(spawn.mock.callCount(), 0);
	});

	test('kill ends a child that ignores SIGTERM', async () => {
		const run = script('process.on("SIGTERM", () => {}); console.log("ready"); setInterval(() => {}, 1000);');
		await new Promise(resolve => run.proc.stdout.once('data', resolve));
		run.proc.kill();
		await run.exited;
		assert.deepStrictEqual(run.codes, [null]);
		assert.doesNotThrow(() => run.proc.kill());
	});

	test('an error followed by exit counts once', async () => {
		const run = script('setTimeout(() => process.exit(0), 200);');
		mock.method(childProcess.ChildProcess.prototype, 'kill', function (this: childProcess.ChildProcess) {
			this.emit('error', nodeError('EPERM'));
			return false;
		});
		run.proc.kill();
		await run.drained;
		await sleep();
		assert.deepStrictEqual(run.codes, [null]);
		assert.strictEqual(log.lines.length, 1);
		assert.ok(log.lines[0].includes('EPERM') && !log.lines[0].includes('s3cret'), log.lines[0]);
	});

	test('a child that closed its stdin gives a logged EPIPE', async () => {
		const run = script('require("node:fs").closeSync(0); console.log("closed"); setTimeout(() => {}, 1000);');
		await new Promise(resolve => run.proc.stdout.once('data', resolve));
		run.proc.stdin.write('x\n');
		await sleep(100);
		assert.strictEqual(log.lines.length, 1);
		assert.ok(log.lines[0].includes('EPIPE'), log.lines[0]);
	});

	test('an error on stdout or stderr is logged, not thrown', () => {
		const run = script('');
		run.proc.stdout.emit('error', nodeError('EIO'));
		run.proc.stderr.emit('error', new Error('s3cret'));
		assert.strictEqual(log.lines.length, 2);
		assert.ok(log.lines[0].includes('EIO') && log.lines[1].includes('unknown'), log.lines.join('|'));
		assert.ok(!log.lines.join('').includes('s3cret'));
	});

	test('a child without pipes gives one onExit(null) and one log line', async () => {
		mock.method(childProcess, 'spawn', () => {
			const child = new childProcess.ChildProcess();
			process.nextTick(() => child.emit('error', nodeError('EMFILE')));
			return child;
		});
		const run = start(process.execPath);
		await run.exited;
		await sleep();
		assert.deepStrictEqual(run.codes, [null]);
		assert.strictEqual(log.lines.length, 1);
		assert.ok(log.lines[0].includes('EMFILE'), log.lines[0]);
		assert.doesNotThrow(() => {
			run.proc.stdin.write('x\n');
			run.proc.kill();
		});
	});

	test('spawn gets no shell and a hidden window on every platform', async () => {
		const spawn = mock.method(childProcess, 'spawn', () => { throw new Error('s3cret'); });
		const platform = Object.getOwnPropertyDescriptor(process, 'platform');
		assert.ok(platform);
		try {
			for (const value of ['linux', 'win32']) {
				Object.defineProperty(process, 'platform', { ...platform, value });
				start(process.execPath, ['serve']);
			}
		} finally {
			Object.defineProperty(process, 'platform', platform);
		}
		await Promise.all(runs.map(run => run.exited));
		const options = { stdio: 'pipe', shell: false, windowsHide: true };
		assert.deepStrictEqual(spawn.mock.calls.map(call => call.arguments.at(2)), [options, options]);
		assert.strictEqual(log.lines.length, 2);
		assert.ok(log.lines.every(line => line.includes('unknown') && !line.includes('s3cret')), log.lines.join('|'));
	});
});
