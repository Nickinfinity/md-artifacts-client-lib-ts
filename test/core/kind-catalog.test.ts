import * as assert from 'node:assert';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import { KindCatalog, type KindRow } from '../../src/core/kinds/kind-catalog.js';
import { EngineFixtures } from '../support/engine-fixtures.js';

const good: KindRow = {
	type: 'Invented', dir: 'Invented', contexts: ['editor', 'terminal', 'explorer', 'all'], defaultEnabled: false,
	writesFile: true, outputNameKey: 'target', multiBlock: false, content: 'code',
	language: { mode: 'locked', default: 'bash' },
};
const other: KindRow = { type: 'Other', dir: 'Other', contexts: [], defaultEnabled: true, writesFile: false, multiBlock: true, content: 'other' };

/** The error `get` must throw: a code with the type, and nothing else. */
const refusal = (code: string, type: string) => (error: unknown): boolean => {
	assert.ok(error instanceof EngineRequestError);
	assert.deepStrictEqual(error.data, { code, params: { type } });
	return true;
};

/** A spoiled row is refused by `get`, missing in `list()`, and the other kinds still answer. */
function assertRefused(spoiled: object, label: string): void {
	const kinds = new KindCatalog([good, { ...good, type: 'Bad', ...spoiled }, other]);
	assert.throws(() => kinds.get('Bad'), refusal('client.protocol', 'Bad'), label);
	assert.deepStrictEqual(kinds.list().map(kind => kind.type), ['Invented', 'Other'], label);
	assert.deepStrictEqual([kinds.get('Invented'), kinds.get('Other')], [good, other], label);
}

suite('KindCatalog', () => {
	test('a good row gives its facts and no other field', () => {
		const kinds = new KindCatalog([{ ...good, extra: 1 } as KindRow, other]);
		assert.deepStrictEqual(kinds.get('Invented'), good);
		assert.deepStrictEqual(kinds.list(), [good, other]);
	});

	test('a kind of variables is understood, and its language keeps the known keys only', () => {
		const row: KindRow = { ...good, content: 'variables', language: { mode: 'free', default: '', extra: 1 } };
		assert.deepStrictEqual(new KindCatalog([row]).get('Invented'), { ...good, content: 'variables', language: { mode: 'free', default: '' } });
	});

	test('the recorded engine types are all understood, in order', () => {
		const rows = new EngineFixtures().initializeReply().types.map(type => ({ ...type, content: 'code' }));
		assert.deepStrictEqual(new KindCatalog(rows).list(), rows);
	});

	test('a type the engine lacks throws client.unknown_type', () => {
		const kinds = new KindCatalog([good]);
		for (const type of ['Nope', 'constructor', '__proto__']) {
			assert.throws(() => kinds.get(type), refusal('client.unknown_type', type));
		}
	});

	test('two rows of one type throw client.protocol, the same object included', () => {
		for (const second of [good, { ...good }, { type: 'Invented' }]) {
			assert.throws(() => new KindCatalog([good, other, second]), refusal('client.protocol', 'Invented'));
		}
	});

	test('a wrong fact refuses its row only', () => {
		const spoiled: readonly object[] = [
			{ dir: 5 }, { dir: undefined },
			{ contexts: ['editor', 'web'] }, { contexts: 'editor' }, { contexts: undefined },
			{ defaultEnabled: 'false' }, { writesFile: 1 }, { multiBlock: undefined },
			{ outputNameKey: 'name' }, { outputNameKey: null },
			{ content: 'text' }, { content: undefined },
			{ language: 'bash' }, { language: null },
			{ language: { mode: 'auto', default: 'bash' } }, { language: { mode: 'free' } },
		];
		for (const fact of spoiled) {
			assertRefused(fact, JSON.stringify(fact) ?? 'undefined');
		}
	});

	test('dir: only one plain folder name reaches the path a consumer joins and passes to create', () => {
		const dirs = ['../../x', '..', '.', 'a\0b', 'a/b', 'a\\b', '/x', 'C:', '', '.. ', 'a.'];
		for (const dir of dirs) {
			assertRefused({ dir }, JSON.stringify(dir));
			const sink = new KindCatalog([good, { ...good, type: 'Bad', dir }]).list().map(kind => `${kind.dir}/note.md`);
			assert.deepStrictEqual(sink, ['Invented/note.md'], JSON.stringify(dir));
		}
	});
});
