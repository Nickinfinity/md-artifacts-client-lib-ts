import * as assert from 'node:assert';
import type { MdaClient } from '../../src/core/client/mda-client.js';
import { MdaClientFactory } from '../../src/core/client/mda-client-factory.js';
import type { ArtifactGateway } from '../../src/core/contracts/artifact-gateway.js';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import { EngineContractSuite } from '../../src/testing/engine-contract-suite.js';
import { EngineSession } from '../support/engine-session.js';

/** The real gateway with one promise broken each. */
const BROKEN: Readonly<Record<string, (good: ArtifactGateway) => Partial<ArtifactGateway>>> = {
	'the old hash returned': good => ({ update: async (ref, draft) => { await good.update(ref, draft); return ref; } }),
	'a stale write that passes': good => ({ update: async (ref, draft) => good.update((await good.read(ref.path)).ref, draft) }),
	'a stale delete that passes': good => ({ delete: async ref => good.delete((await good.read(ref.path)).ref) }),
	'a stale code patch that passes': good => ({ patchCode: async (ref, code, block) => good.patchCode((await good.read(ref.path)).ref, code, block) }),
	'a description patch that loses the tags': good => ({
		patchDescription: async (ref, text) => good.update(await good.patchDescription(ref, text), { ...await good.read(ref.path), tags: [] }),
	}),
	'a create that overwrites': good => ({
		create: (path, draft) => good.create(path, draft).catch(async () => good.update((await good.read(path)).ref, draft)),
	}),
	'properties lost': good => ({ read: async path => ({ ...await good.read(path), properties: {} }) }),
	'variables of a code block lost': good => ({
		read: async path => {
			const note = await good.read(path);
			return { ...note, blocks: note.blocks.map(block => block.code === '' ? block : { ...block, variables: [] }) };
		},
	}),
	// Only a note as read has a `ref`: every other write stays as it is.
	'an unchanged save that changes the file': good => ({
		update: (ref, draft) => good.update(ref, 'ref' in draft ? { ...draft, description: `${draft.description}.` } : draft),
	}),
	'a conflict without its params': good => ({
		update: (ref, draft) => good.update(ref, draft).catch((error: unknown) => {
			throw error instanceof EngineRequestError ? new EngineRequestError({ code: error.data.code, params: {} }) : error;
		}),
	}),
};

suite('engine contract', () => {
	let session: EngineSession;
	let client: MdaClient;
	// A new vault for each test: a broken client leaves its note behind.
	setup(async function () {
		session = EngineSession.open(this);
		client = new MdaClientFactory({
			enginePath: session.binary, searchPath: undefined, platform: process.platform, debug: 'off', requiredKinds: [], log: session.log,
		}).create();
		assert.strictEqual(await client.vault.current(), undefined);
		await client.vault.select(session.vault, { createDefaults: true });
	});
	teardown(() => { client?.dispose(); session?.close(); });

	test('every type of the real engine keeps the contract', async function () {
		this.timeout(30_000);
		const checked = await new EngineContractSuite(client).run();
		console.log('      checked:', checked.join(', '));
		assert.ok(checked.length > 0);
	});

	for (const [name, change] of Object.entries(BROKEN)) {
		test(`fails on: ${name}`, async function () {
			this.timeout(30_000);
			const artifacts = Object.assign(Object.create(client.artifacts) as ArtifactGateway, change(client.artifacts));
			const broken = Object.assign(Object.create(client) as MdaClient, { artifacts });
			await assert.rejects(new EngineContractSuite(broken).run(), (error: unknown) => {
				assert.ok(error instanceof Error);
				assert.match(error.message, /^contract broken for type /);
				assert.ok(error.cause instanceof assert.AssertionError, String(error.cause));
				return true;
			});
		});
	}
});
