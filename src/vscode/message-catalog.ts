import * as vscode from 'vscode';
import type { EngineErrorData } from '../core/contracts/request-error.js';
import { DisplayText } from './display-text.js';

/**
 * Writes the text of one code. `param` gives a param ready to show, or `''` when it is missing.
 *
 * Pattern: Strategy
 *
 * @example
 * const text: MessageText = param => vscode.l10n.t('Path not found: {0}', param('path'));
 */
export type MessageText = (param: (name: string) => string) => string;

/**
 * Localised texts by code. A map, because a code is untrusted: `constructor` is no text.
 *
 * Pattern: Value Object
 *
 * @example
 * const own: ReadonlyMap<string, MessageText> = new Map([['file.exists', () => vscode.l10n.t('Pick another name.')]]);
 */
export interface MessageTable extends ReadonlyMap<string, MessageText> {}

/**
 * Finds the text of an error or a warning. The texts are plain: escape them before they reach HTML.
 *
 * Pattern: Registry
 *
 * @example
 * const catalog = new MessageCatalog([CLIENT_MESSAGES, VARIABLES_MESSAGES]);
 */
export class MessageCatalog {
	private readonly texts: MessageTable;

	/**
	 * Joins the tables.
	 *
	 * @param tables - The shared one, those of the features in use, then the consumer's own: of two
	 * texts for one code the last wins.
	 * @example
	 * new MessageCatalog([CLIENT_MESSAGES]);
	 */
	constructor(tables: readonly MessageTable[]) {
		this.texts = new Map(tables.flatMap(table => [...table]));
	}

	/**
	 * The text of an error. Never throws for a code or a param.
	 *
	 * @param error - A code with its params, as an error, a note or a skipped step carries it.
	 * @returns One line; for a code without a text a general one that names it.
	 * @example
	 * catalog.error({ code: 'path.not_found', params: { path: 'a.md' } });
	 */
	error(error: EngineErrorData): string {
		return this.find(error) ?? vscode.l10n.t('Engine error: {0}', new DisplayText(error.code).shown);
	}

	/**
	 * The text of a warning. Never throws for a code or a param.
	 *
	 * @param warning - A code with its params.
	 * @returns As `error`.
	 * @example
	 * result.warnings.map(warning => catalog.warning(warning));
	 */
	warning(warning: EngineErrorData): string {
		return this.find(warning) ?? vscode.l10n.t('Engine warning: {0}', new DisplayText(warning.code).shown);
	}

	/**
	 * Looks a code up.
	 *
	 * @param data - The code with its params.
	 * @returns Its text, or `undefined`.
	 * @example
	 * this.find({ code: 'client.timeout', params: {} });
	 */
	private find(data: EngineErrorData): string | undefined {
		return this.texts.get(data.code)?.(name =>
			Object.hasOwn(data.params, name) ? new DisplayText(data.params[name]).shown : '');
	}
}
