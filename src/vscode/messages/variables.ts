import * as vscode from 'vscode';
import type { MessageText } from '../message-catalog.js';

/** The texts of the codes that only the feature `variables` brings. */
export const VARIABLES_MESSAGES: ReadonlyMap<string, MessageText> = new Map<string, MessageText>([
	['vars.bad_name', param => vscode.l10n.t('Invalid variable name: {0}', param('name'))],
	['vars.var_exists', param => vscode.l10n.t('Variable already exists: {0}', param('name'))],
	['vars.var_not_found', param => vscode.l10n.t('Variable not found: {0}', param('name'))],
	['vars.subset_exists', param => vscode.l10n.t('Sub-set already exists: {0}', param('heading'))],
	['vars.bad_heading', param => vscode.l10n.t('Invalid sub-set heading: {0}', param('reason'))],
	['vars.untitled_description', () => vscode.l10n.t('An untitled sub-set cannot have a description.')],
	['vars.bad_title', () => vscode.l10n.t('Invalid title.')],
]);
