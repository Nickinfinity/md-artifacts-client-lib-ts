import * as assert from 'node:assert';
import type { MdaClient } from '../../src/core/client/mda-client.js';
import { MdaClientFactory } from '../../src/core/client/mda-client-factory.js';
import { EngineContractSuite } from '../../src/testing/engine-contract-suite.js';
import { EngineSession } from '../support/engine-session.js';

suite('engine contract', () => {
	let session: EngineSession | undefined;
	let client: MdaClient | undefined;
	suiteSetup(function () { session = EngineSession.open(this); });
	suiteTeardown(() => { client?.dispose(); session?.close(); });

	test('every type of the real engine keeps the contract', async function () {
		this.timeout(30_000);
		assert.ok(session);
		client = new MdaClientFactory({
			enginePath: session.binary, searchPath: undefined, platform: process.platform, debug: 'off', requiredKinds: [], log: session.log,
		}).create();
		assert.strictEqual(await client.vault.current(), undefined);
		await client.vault.select(session.vault, { createDefaults: true });
		const checked = await new EngineContractSuite(client).run();
		console.log('      checked:', checked.join(', '));
		assert.ok(checked.length > 0);
	});
});
