import * as vscode from 'vscode';
import type { MessageText } from '../message-catalog.js';

/** The texts of the codes that only the feature `rendering` brings. */
export const RENDERING_MESSAGES: ReadonlyMap<string, MessageText> = new Map<string, MessageText>([
	['render.limit', param => vscode.l10n.t('Render limit exceeded: {0} (max {1}).', param('limit'), param('max'))],
	['render.unknown_var', param => vscode.l10n.t('Line {0}: unknown variable {1}', param('line'), param('name') || param('path'))],
	['render.each_not_list', param => vscode.l10n.t('Line {0}: {1} is not a list.', param('line'), param('name') || param('path'))],
	['render.unterminated', param => vscode.l10n.t('Line {0}: unterminated block for {1}.', param('line'), param('name') || param('path'))],
	['render.unmatched_end', param => vscode.l10n.t('Line {0}: end tag without a start for {1}.', param('line'), param('name') || param('path'))],
	['render.self_nested', param => vscode.l10n.t('Line {0}: {1} is nested in itself.', param('line'), param('name') || param('path'))],
	['render.not_scalar', param => vscode.l10n.t('Line {0}: {1} is not a single value.', param('line'), param('name') || param('path'))],
	['render.join_record', param => vscode.l10n.t('Line {0}: cannot join records for {1}.', param('line'), param('name') || param('path'))],
	['render.join_empty', param => vscode.l10n.t('Line {0}: nothing to join for {1}.', param('line'), param('name') || param('path'))],
]);
