import * as vscode from 'vscode';
import type { ConflictPrompt } from '../core/write/conflict-prompt.js';
import { DisplayText } from './display-text.js';
import type { ConfirmPrompt } from './ports.js';

/**
 * Asks about a changed or existing file in a modal dialog.
 *
 * Pattern: Strategy (concrete)
 *
 * @example
 * const prompt = new ModalConflictPrompt(new VsConfirmPrompt());
 */
export class ModalConflictPrompt implements ConflictPrompt {
	/**
	 * Takes the dialog.
	 *
	 * @param confirm - Asks the question.
	 * @example
	 * new ModalConflictPrompt(confirm);
	 */
	constructor(private readonly confirm: ConfirmPrompt) {}

	/** @inheritdoc */
	askReload(file: string): Promise<boolean> {
		const name = new DisplayText(file).shown;
		const message = name
			? vscode.l10n.t('"{0}" changed on disk since it was opened.', name)
			: vscode.l10n.t('The file changed on disk since it was opened.');
		return this.confirm.ask({ message, action: vscode.l10n.t('Reload') });
	}

	/** @inheritdoc */
	askOverwrite(file: string): Promise<boolean> {
		const name = new DisplayText(file).shown;
		const message = name ? vscode.l10n.t('Overwrite "{0}"?', name) : vscode.l10n.t('Overwrite the existing file?');
		return this.confirm.ask({ message, action: vscode.l10n.t('Overwrite') });
	}
}
