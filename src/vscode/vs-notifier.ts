import * as vscode from 'vscode';
import type { Notifier } from './ports.js';

/**
 * Shows toasts of VS Code.
 *
 * Pattern: Adapter
 *
 * @example
 * const notifier = new VsNotifier();
 */
export class VsNotifier implements Notifier {
	/** @inheritdoc */
	error(message: string, ...actions: readonly string[]): Promise<string | undefined> {
		return Promise.resolve(vscode.window.showErrorMessage(this.withoutLinks(message), ...actions));
	}

	/** @inheritdoc */
	warning(message: string, ...actions: readonly string[]): Promise<string | undefined> {
		return Promise.resolve(vscode.window.showWarningMessage(this.withoutLinks(message), ...actions));
	}

	/** @inheritdoc */
	info(message: string, ...actions: readonly string[]): Promise<string | undefined> {
		return Promise.resolve(vscode.window.showInformationMessage(this.withoutLinks(message), ...actions));
	}

	/**
	 * Breaks every Markdown link. VS Code turns `[text](command:id)` in a toast into a link that runs
	 * the command, and a message can hold the name of a file.
	 *
	 * @param message - The text to show.
	 * @returns The text with a space inside each `](`.
	 * @example
	 * this.withoutLinks('[a](command:b)'); // '[a] (command:b)'
	 */
	private withoutLinks(message: string): string {
		return message.replaceAll('](', '] (');
	}
}
