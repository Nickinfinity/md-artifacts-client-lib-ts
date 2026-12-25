import * as fs from 'node:fs';
import * as path from 'node:path';
import type { InitializeResult } from '../../src/core/engine/ops.js';

/**
 * One recorded request with its expected answer.
 *
 * Pattern: DTO
 *
 * @example
 * const c: OpCase = { method: 'config.get', name: 'none', params: {}, expect: { source: 'none' } };
 */
export interface OpCase {
	readonly method: string;
	readonly name: string;
	readonly params: unknown;
	readonly expect?: unknown;
	readonly expectError?: string;
	readonly expectErrorParams?: Readonly<Record<string, string>>;
}

/**
 * Reads the recorded engine replies.
 *
 * Pattern: Repository
 *
 * @example
 * new EngineFixtures().opCases().length; // 476
 */
export class EngineFixtures {
	/**
	 * Takes the fixture folder.
	 *
	 * @param root - Absolute path; the folder of this repo by default.
	 * @example
	 * new EngineFixtures();
	 */
	constructor(private readonly root: string = path.resolve('test/fixtures/engine')) {}

	/**
	 * The recorded `initialize` reply.
	 *
	 * @param over - Fields to replace.
	 * @returns A new object on every call.
	 * @example
	 * fixtures.initializeReply({ protocol: '3.0' });
	 */
	initializeReply(over: Partial<InitializeResult> = {}): InitializeResult {
		return { ...(this.read('initialize.json') as InitializeResult), ...over };
	}

	/**
	 * Every op case but `system.ops`, which lists the ops themselves.
	 *
	 * @returns The cases, sorted by method and name; absent `params` become `{}`.
	 * @example
	 * fixtures.opCases().filter(c => c.method === 'config.get');
	 */
	opCases(): readonly OpCase[] {
		const root = path.join(this.root, 'op-cases');
		return fs.readdirSync(root)
			.filter(method => method !== 'system.ops')
			.sort()
			.flatMap(method => fs.readdirSync(path.join(root, method))
				.filter(file => file.endsWith('.json'))
				.sort()
				.map(file => this.opCase(method, file)));
	}

	/**
	 * Reads one case.
	 *
	 * @param method - The op, which is its folder.
	 * @param file - The file name.
	 * @returns The case under this repo's field names.
	 * @example
	 * this.opCase('config.get', 'none.json');
	 */
	private opCase(method: string, file: string): OpCase {
		const raw = this.read(path.join('op-cases', method, file)) as Record<string, unknown>;
		return {
			method,
			name: path.basename(file, '.json'),
			params: raw['params'] ?? {},
			expect: raw['expect'],
			expectError: raw['expect_error'] as string | undefined,
			expectErrorParams: raw['expect_error_params'] as Record<string, string> | undefined,
		};
	}

	/**
	 * Parses one fixture; a recorded file of this repo is trusted.
	 *
	 * @param file - Path under the fixture folder.
	 * @returns The parsed JSON.
	 * @example
	 * this.read('codes.json');
	 */
	private read(file: string): unknown {
		return JSON.parse(fs.readFileSync(path.join(this.root, file), 'utf8'));
	}
}
