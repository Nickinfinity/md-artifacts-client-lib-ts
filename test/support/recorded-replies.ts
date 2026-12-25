import type { FakeEngineClient } from '../../src/testing/fake-engine-client.js';
import { FakeEngineClient as Fake } from '../../src/testing/fake-engine-client.js';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import type { EngineMethod } from '../../src/core/engine/ops.js';
import { EngineFixtures, type OpCase } from './engine-fixtures.js';

/**
 * Plays every recorded case of some ops through one adapter.
 *
 * Pattern: Iterator
 *
 * @example
 * await new RecordedReplies({ 'types.list': engine => new EngineTypesGateway(engine).list() }).play();
 */
export class RecordedReplies {
	/**
	 * Takes the calls.
	 *
	 * @param calls - The adapter call that sends each op.
	 * @example
	 * new RecordedReplies(calls);
	 */
	constructor(private readonly calls: Readonly<Partial<Record<EngineMethod, (engine: FakeEngineClient) => Promise<unknown>>>>) {}

	/**
	 * Plays them.
	 *
	 * @returns Per op `good/refused`, and one line per case that did neither map nor pass its code on.
	 * @example
	 * const { failures } = await recorded.play();
	 */
	async play(): Promise<{ readonly counts: Readonly<Record<string, string>>; readonly failures: readonly string[] }> {
		const failures: string[] = [];
		const counts: Record<string, string> = {};
		for (const [method, call] of Object.entries(this.calls)) {
			const cases = new EngineFixtures().opCases().filter(c => c.method === method);
			if (cases.length === 0) { failures.push(`${method}: no case`); }
			for (const c of cases) { failures.push(...await this.one(method as EngineMethod, call, c)); }
			counts[method] = `${cases.filter(c => c.expectError === undefined).length}/${cases.filter(c => c.expectError !== undefined).length}`;
		}
		return { counts, failures };
	}

	/**
	 * Plays one case.
	 *
	 * @param method - The op.
	 * @param call - The adapter call.
	 * @param c - The case.
	 * @returns What went wrong, if anything.
	 * @example
	 * await this.one('types.list', call, c);
	 */
	private async one(method: EngineMethod, call: (engine: FakeEngineClient) => Promise<unknown>, c: OpCase): Promise<string[]> {
		const reply = c.expectError === undefined ? c.expect : new EngineRequestError({ code: c.expectError, params: { ...c.expectErrorParams } });
		const code = await call(new Fake().on(method, reply)).then(() => undefined, (e: unknown) => e instanceof EngineRequestError ? e.data.code : String(e));
		return code === c.expectError ? [] : [`${method}/${c.name}: ${code} instead of ${c.expectError ?? 'a value'}`];
	}
}
