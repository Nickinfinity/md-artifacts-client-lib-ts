import * as vscode from 'vscode';
import type { MessageText } from '../message-catalog.js';

/** The texts of the codes that only the feature `indexes` brings. */
export const INDEXES_MESSAGES: ReadonlyMap<string, MessageText> = new Map<string, MessageText>([
	['index.not_index', param => vscode.l10n.t('Not an index artifact: {0}', param('path'))],
	['index.limit', param => vscode.l10n.t('Index limit exceeded: {0} (max {1}).', param('limit'), param('max'))],
]);
