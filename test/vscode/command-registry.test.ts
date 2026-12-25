import * as assert from 'node:assert';
import * as vscode from 'vscode';
import { EngineRequestError } from '../../src/core/contracts/request-error.js';
import { CommandRegistry } from '../../src/vscode/command-registry.js';

// Ids stay registered for the whole host run: these are this suite's own.
const FIRST = 'mda-test.command-registry.first';
const SECOND = 'mda-test.command-registry.second';

suite('CommandRegistry', () => {
	let reported: EngineRequestError[];
	let commands: CommandRegistry;

	setup(() => {
		reported = [];
		commands = new CommandRegistry({ report: error => { reported.push(error); } });
	});
	teardown(() => commands.dispose());

	test('passes the arguments in order and gives the answer back', async () => {
		commands.register({ id: FIRST, run: (...args) => args });
		assert.deepStrictEqual(await vscode.commands.executeCommand(FIRST, 'a', 2), ['a', 2]);
		assert.deepStrictEqual(reported, []);
	});

	test('reports a rejected engine error once and does not reject', async () => {
		const failure = EngineRequestError.client('client.closed');
		commands.register({ id: FIRST, run: () => Promise.reject(failure) });
		assert.strictEqual(await vscode.commands.executeCommand(FIRST), undefined);
		assert.deepStrictEqual(reported, [failure]);
	});

	test('treats an engine error thrown at once as a rejected one', async () => {
		const failure = EngineRequestError.client('client.closed');
		commands.register({ id: FIRST, run: () => { throw failure; } });
		assert.strictEqual(await vscode.commands.executeCommand(FIRST), undefined);
		assert.deepStrictEqual(reported, [failure]);
	});

	test('lets any other error reject outward, unreported', async () => {
		commands.register({ id: FIRST, run: () => Promise.reject(new Error('boom')) });
		commands.register({ id: SECOND, run: () => { throw new Error('bang'); } });
		await assert.rejects(async () => vscode.commands.executeCommand(FIRST), /boom/);
		await assert.rejects(async () => vscode.commands.executeCommand(SECOND), /bang/);
		assert.deepStrictEqual(reported, []);
	});

	test('throws for an id that exists and keeps the first', async () => {
		commands.register({ id: FIRST, run: () => 1 });
		assert.throws(() => commands.register({ id: FIRST, run: () => 2 }), /already exists/);
		assert.strictEqual(await vscode.commands.executeCommand(FIRST), 1);
		commands.dispose();
		assert.ok(!(await vscode.commands.getCommands()).includes(FIRST));
	});

	test('dispose frees every id', async () => {
		commands.register({ id: FIRST, run: () => 1 });
		commands.register({ id: SECOND, run: () => 2 });
		commands.dispose();
		const known = await vscode.commands.getCommands();
		assert.deepStrictEqual([FIRST, SECOND].filter(id => known.includes(id)), []);
		commands.register({ id: FIRST, run: () => 3 });
		commands.register({ id: SECOND, run: () => 4 });
		assert.strictEqual(await vscode.commands.executeCommand(SECOND), 4);
	});
});
