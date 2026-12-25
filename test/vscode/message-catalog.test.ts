import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ClientErrorCode, EngineErrorData } from '../../src/core/contracts/request-error.js';
import { MessageCatalog, type MessageTable, type MessageText } from '../../src/vscode/message-catalog.js';
import { CLIENT_MESSAGES } from '../../src/vscode/messages/client.js';
import { INDEXES_MESSAGES } from '../../src/vscode/messages/indexes.js';
import { RENDERING_MESSAGES } from '../../src/vscode/messages/rendering.js';
import { VARIABLES_MESSAGES } from '../../src/vscode/messages/variables.js';
import { EngineFixtures } from '../support/engine-fixtures.js';

/** Codes that no request of this client brings back, with the place they come from. */
const UNREACHABLE: Readonly<Record<string, string>> = {
	'index.unsluggable': 'index.create',
	'migrate.leading_blank': 'migrate.frontmatter.plan and .apply',
	'migrate.pending': 'vault.validate',
	'migrate.quoted_type': 'migrate.frontmatter.plan and .apply',
	'migrate.up_to_date': 'migrate.frontmatter.apply',
	'protocol.already_initialized': 'a second initialize',
	'protocol.version_mismatch': 'initialize; HandshakeCheck turns it into client.incompatible',
	'rename.index_link': 'artifact.rename',
	'rename.link_update_failed': 'artifact.rename',
	'rename.links_unchecked': 'artifact.rename',
	'render.contains_escape': 'the command line of the engine, never mda serve',
	'render.unjoinable': 'the param join, which ops.ts does not have',
	'vars.fenceless_section': 'vault.validate',
	'vars.mixed_file': 'vault.validate',
	'vars.untagged_defaults': 'vault.validate',
	'vault.unknown': 'vault.use',
};

/** The codes this client raises itself, which `codes.json` does not list. */
const CLIENT_CODES: readonly string[] = Object.keys({
	'client.closed': true,
	'client.exited': true,
	'client.incompatible': true,
	'client.invalid_path': true,
	'client.not_found': true,
	'client.protocol': true,
	'client.timeout': true,
	'client.unavailable': true,
	'client.unknown_type': true,
} satisfies Record<ClientErrorCode, true>);

const TABLES: readonly MessageTable[] = [CLIENT_MESSAGES, VARIABLES_MESSAGES, RENDERING_MESSAGES, INDEXES_MESSAGES];
const all = new MessageCatalog(TABLES);
const HOSTILE: readonly string[] = ['a\nb', 'a\u2028b', 'a\u202Eb', 'x'.repeat(10_000)];
const UNSEEN = /[\n\u2028\u202E]/;

/**
 * Fails unless the text is one short line.
 *
 * @param text - What the catalog answered.
 * @example
 * assertFit('Engine error: x.y');
 */
const assertFit = (text: string): void => {
	assert.ok(!UNSEEN.test(text), JSON.stringify(text.slice(0, 80)));
	assert.ok(text.length < 400, `length ${text.length}`);
};

suite('MessageCatalog', () => {
	test('an unknown code, and the code constructor, get the general text', () => {
		assert.strictEqual(all.error({ code: 'x.y', params: {} }), 'Engine error: x.y');
		assert.strictEqual(all.error({ code: 'constructor', params: {} }), 'Engine error: constructor');
		assert.strictEqual(all.warning({ code: 'render.zzz', params: {} }), 'Engine warning: render.zzz');
		assert.strictEqual(all.warning({ code: '__proto__', params: {} }), 'Engine warning: __proto__');
	});

	test('every code of codes.json is in one table or in UNREACHABLE, never both', () => {
		const codes = JSON.parse(fs.readFileSync(path.resolve('test/fixtures/engine/codes.json'), 'utf8')) as { errors: string[]; warnings: string[] };
		const listed = [...TABLES.flatMap(table => [...table.keys()]), ...Object.keys(UNREACHABLE)];
		assert.deepStrictEqual(listed.sort(), [...codes.errors, ...codes.warnings, ...CLIENT_CODES].sort());
		assert.strictEqual(Object.keys(UNREACHABLE).length, 16);
	});

	test('each feature table holds its own prefix only', () => {
		const prefixes: readonly [MessageTable, string][] = [[VARIABLES_MESSAGES, 'vars.'], [RENDERING_MESSAGES, 'render.'], [INDEXES_MESSAGES, 'index.']];
		for (const [table, prefix] of prefixes) {
			assert.ok(table.size > 0 && [...table.keys()].every(code => code.startsWith(prefix)), prefix);
		}
		const shared = [...CLIENT_MESSAGES.keys()];
		assert.ok(!shared.some(code => prefixes.some(([, prefix]) => code.startsWith(prefix))));
		const alone = new MessageCatalog([CLIENT_MESSAGES]);
		assert.strictEqual(alone.error({ code: 'vars.bad_title', params: {} }), 'Engine error: vars.bad_title');
		assert.strictEqual(alone.error({ code: 'artifact.vars_invalid', params: { path: 'a.md' } }), 'Invalid variables in a.md.');
	});

	test('every listed code yields a non-empty text of its own', () => {
		for (const code of TABLES.flatMap(table => [...table.keys()])) {
			const text = all.error({ code, params: {} });
			assert.ok(text.length > 0 && !text.startsWith('Engine error:'), code);
		}
	});

	test('params reach the text', () => {
		assert.ok(all.error({ code: 'file.conflict', params: { path: 'Snippets/a.md', expected: 'x', actual: 'y' } }).includes('Snippets/a.md'));
		assert.ok(all.error({ code: 'client.incompatible', params: { missing: 'Snippet:Snips' } }).includes('Snippet:Snips'));
		const versions = all.error({ code: 'client.incompatible', params: { engine: '9.9.9', protocol: '7.1' } });
		assert.ok(versions.includes('9.9.9') && versions.includes('7.1'));
		assert.ok(all.warning({ code: 'render.unknown_var', params: { line: '3', name: 'VK-x' } }).includes('VK-x'));
		assert.ok(all.warning({ code: 'render.unknown_var', params: { line: '3', path: 'p.q' } }).includes('p.q'));
	});

	test('op.bad_request never shows its reason', () => {
		const text = all.error({ code: 'op.bad_request', params: { reason: 'SECRET' } });
		assert.strictEqual(text, 'The engine rejected the request as malformed.');
	});

	test('client.not_found has no path, client.incompatible without params shows ? twice', () => {
		assert.strictEqual(all.error({ code: 'client.not_found', params: {} }), 'Engine executable not found.');
		assert.strictEqual(all.error({ code: 'client.incompatible', params: {} }), 'Engine ? (protocol ?) is not compatible with this extension.');
	});

	test('a param is read as an own key only', () => {
		const own: ReadonlyMap<string, MessageText> = new Map<string, MessageText>([['x.y', param => `<${param('constructor')}${param('__proto__')}>`]]);
		assert.strictEqual(new MessageCatalog([own]).error({ code: 'x.y', params: {} }), '<>');
	});

	test('of two tables with one code the last wins', () => {
		const own: ReadonlyMap<string, MessageText> = new Map<string, MessageText>([['file.exists', () => 'Pick another name.']]);
		assert.strictEqual(new MessageCatalog([CLIENT_MESSAGES, own]).error({ code: 'file.exists', params: {} }), 'Pick another name.');
		assert.notStrictEqual(new MessageCatalog([own, CLIENT_MESSAGES]).error({ code: 'file.exists', params: {} }), 'Pick another name.');
	});

	test('a hostile param is one short line', () => {
		for (const value of HOSTILE) {
			const text = all.error({ code: 'path.not_found', params: { path: value } });
			assert.ok(text.startsWith('Path not found: '));
			assertFit(text);
			assertFit(all.warning({ code: 'render.unknown_var', params: { line: value, name: value } }).slice(0, 300));
			assertFit(all.error({ code: 'artifact.unrepresentable', params: { field: value, reason: value } }).slice(0, 300));
		}
	});

	test('a hostile unknown code is one short line', () => {
		for (const code of HOSTILE) {
			const error = all.error({ code, params: {} });
			const warning = all.warning({ code, params: {} });
			assert.ok(error.startsWith('Engine error: ') && warning.startsWith('Engine warning: '));
			assertFit(error);
			assertFit(warning);
		}
	});

	test('a text asks only for params that the op cases record', () => {
		const recorded: EngineErrorData[] = [];
		/**
		 * Collects every code with params inside a recorded reply.
		 *
		 * @param value - Any part of the reply.
		 * @example
		 * walk(c.expect);
		 */
		const walk = (value: unknown): void => {
			if (typeof value !== 'object' || value === null) { return; }
			const { code, params } = value as Partial<EngineErrorData>;
			if (typeof code === 'string' && typeof params === 'object') { recorded.push({ code, params }); }
			Object.values(value).forEach(walk);
		};
		for (const c of new EngineFixtures().opCases()) {
			if (c.expectError && c.expectErrorParams) { recorded.push({ code: c.expectError, params: c.expectErrorParams }); }
			walk(c.expect);
		}
		const tables = new Map(TABLES.flatMap(table => [...table]));
		let checked = 0;
		for (const { code, params } of recorded) {
			const text = tables.get(code);
			if (!text || Object.keys(params).length === 0) { continue; }
			checked++;
			text(name => {
				const fallback = code.startsWith('render.') && name === 'name';
				const optional = code === 'client.incompatible';
				assert.ok(optional || Object.hasOwn(params, name) || (fallback && Object.hasOwn(params, 'path')), `${code} asks for ${name}`);
				return Object.hasOwn(params, name) ? params[name] : '';
			});
		}
		assert.ok(checked > 20, `checked ${checked}`);
	});

	suite('artifact.unrepresentable', () => {
		/**
		 * The text for one refused field.
		 *
		 * @param field - The field.
		 * @param reason - Why it was refused.
		 * @returns The text.
		 * @example
		 * message('title');
		 */
		const message = (field: string, reason = 'round_trip') => all.error({ code: 'artifact.unrepresentable', params: { field, reason } });
		/**
		 * The general text for one refused field.
		 *
		 * @param field - The field.
		 * @returns The expected text.
		 * @example
		 * general('layout/notes');
		 */
		const general = (field: string) => `Field "${field}" cannot be represented: round_trip`;

		test('known fields give advice, never the raw field or reason', () => {
			const cases: readonly [string, string][] = [
				['tags', 'round_trip'], ['blocks', 'multi_block'], ['blocks', 'round_trip'],
				['blocks/0/heading', 'round_trip'], ['blocks/12/description', 'round_trip'],
				['blocks/3/code', 'round_trip'], ['title', 'round_trip'],
			];
			const seen = new Set<string>();
			for (const [field, reason] of cases) {
				const text = message(field, reason);
				assert.ok(text.startsWith('Incorrect format: '), `${field}/${reason}: ${text}`);
				assert.ok(!text.includes(`"${field}"`) && !text.includes(reason), `${field}/${reason} leaks: ${text}`);
				seen.add(text);
			}
			assert.strictEqual(seen.size, cases.length);
			assert.ok(message('blocks', 'multi_block').includes('Keep a single block'));
			assert.ok(message('blocks').includes('give each block a heading'));
		});

		test('an unknown field gets the general text', () => {
			assert.strictEqual(message('layout/notes'), general('layout/notes'));
			assert.strictEqual(message('blocks/0/vars'), general('blocks/0/vars'));
		});

		test('constructor and __proto__ are unknown fields', () => {
			for (const field of ['constructor', '__proto__', 'toString']) {
				assert.strictEqual(message(field), general(field));
			}
		});
	});
});
