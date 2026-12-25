import * as vscode from 'vscode';
import type { ConfirmPrompt, ConfirmQuestion } from './ports.js';

/**
 * Asks in a modal dialog of VS Code.
 *
 * Pattern: Adapter
 *
 * @example
 * const confirm = new VsConfirmPrompt();
 */
export class VsConfirmPrompt implements ConfirmPrompt {
	/** @inheritdoc */
	ask({ message, action, detail }: ConfirmQuestion): Promise<boolean> {
		const options = { modal: true, ...(detail ? { detail } : {}) };
		return Promise.resolve(vscode.window.showWarningMessage(message, options, action)).then(picked => picked === action);
	}
}
