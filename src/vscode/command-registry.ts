import * as vscode from 'vscode';
import { EngineRequestError } from '../core/contracts/request-error.js';
import type { ErrorReporter } from '../core/write/error-reporter.js';
import type { UserCommand } from './ports.js';

/**
 * Registers commands and answers for their engine errors.
 *
 * Pattern: Registry
 *
 * @example
 * const commands = new CommandRegistry(errors);
 */
export class CommandRegistry implements vscode.Disposable {
	private readonly registered: vscode.Disposable[] = [];

	/**
	 * Takes the way to the user.
	 *
	 * @param errors - Shows the engine errors.
	 * @example
	 * new CommandRegistry(errors);
	 */
	constructor(private readonly errors: ErrorReporter) {}

	/**
	 * Registers one command.
	 *
	 * @param command - The command.
	 * @throws What VS Code throws for an id that exists.
	 * @example
	 * commands.register(new RefreshCommand(view));
	 */
	register(command: UserCommand): void {
		this.registered.push(vscode.commands.registerCommand(command.id, (...args: unknown[]) => this.run(command, args)));
	}

	/**
	 * Removes every command.
	 *
	 * @example
	 * context.subscriptions.push(commands);
	 */
	dispose(): void {
		this.registered.splice(0).forEach(registration => registration.dispose());
	}

	/**
	 * Runs a command; an engine error goes to the user and nowhere else.
	 *
	 * @param command - The command.
	 * @param args - Its arguments.
	 * @returns Its answer, or `undefined` after an engine error.
	 * @throws Every other error, for VS Code to show.
	 * @example
	 * await this.run(command, []);
	 */
	private async run(command: UserCommand, args: readonly unknown[]): Promise<unknown> {
		try {
			return await command.run(...args);
		} catch (error) {
			if (!(error instanceof EngineRequestError)) { throw error; }
			this.errors.report(error);
			return undefined;
		}
	}
}
