import * as vscode from 'vscode';
import type { MessageText } from '../message-catalog.js';

/** What to do about a refused field; a field of a block is looked up without its number. */
const UNREPRESENTABLE_ADVICE: ReadonlyMap<string, MessageText> = new Map<string, MessageText>([
	['tags', () => vscode.l10n.t('Incorrect format: a tag must fit on one line. Remove the line break.')],
	['blocks', param => param('reason') === 'multi_block'
		? vscode.l10n.t('Incorrect format: this type holds one code block. Keep a single block and remove the others.')
		: vscode.l10n.t('Incorrect format: with several blocks, give each block a heading.')],
	['blocks/heading', () => vscode.l10n.t('Incorrect format: a block heading must be one line, and no line of its description may start with "##".')],
	['blocks/description', () => vscode.l10n.t('Incorrect format: a block description must not contain three backticks (```).')],
	['blocks/code', () => vscode.l10n.t('Incorrect format: the code must not contain three backticks (```).')],
	['title', () => vscode.l10n.t('Incorrect format: the title must be one line.')],
]);

/** The texts of every code that the shared client can bring. `op.bad_request` never shows its reason. */
export const CLIENT_MESSAGES: ReadonlyMap<string, MessageText> = new Map<string, MessageText>([
	['client.not_found', () => vscode.l10n.t('Engine executable not found.')],
	['client.invalid_path', param => vscode.l10n.t('Invalid path: {0}', param('path'))],
	['client.incompatible', param => param('missing') === ''
		? vscode.l10n.t('Engine {0} (protocol {1}) is not compatible with this extension.', param('engine') || '?', param('protocol') || '?')
		: vscode.l10n.t('Engine lacks required support: {0}', param('missing'))],
	['client.exited', () => vscode.l10n.t('The engine process exited unexpectedly.')],
	['client.timeout', () => vscode.l10n.t('The engine did not answer in time.')],
	['client.protocol', () => vscode.l10n.t('The engine sent an invalid reply.')],
	['client.unavailable', () => vscode.l10n.t('The engine is not available.')],
	['client.closed', () => vscode.l10n.t('The engine session is closed.')],
	['client.unknown_type', param => vscode.l10n.t('The engine has no artifact type "{0}".', param('type'))],
	['op.unknown', param => vscode.l10n.t('Unknown engine operation: {0}', param('name'))],
	['op.bad_request', () => vscode.l10n.t('The engine rejected the request as malformed.')],
	['op.internal', () => vscode.l10n.t('Internal engine error.')],
	['protocol.parse_error', () => vscode.l10n.t('The engine could not parse the request.')],
	['protocol.line_too_long', param => vscode.l10n.t('Request line exceeds {0} bytes.', param('max'))],
	['protocol.not_initialized', () => vscode.l10n.t('Engine not initialized.')],
	['protocol.invalid_request', () => vscode.l10n.t('Invalid engine request.')],
	['path.outside_root', param => vscode.l10n.t('Path is outside the vault: {0}', param('path'))],
	['path.not_found', param => vscode.l10n.t('Path not found: {0}', param('path'))],
	['path.not_dir', param => vscode.l10n.t('Not a directory: {0}', param('path'))],
	['file.too_large', param => vscode.l10n.t('File too large: {0} ({1} bytes, max {2}).', param('path'), param('size'), param('max'))],
	['file.not_regular', param => vscode.l10n.t('Not a regular file: {0}', param('path'))],
	['file.conflict', param => vscode.l10n.t('File changed on disk since it was read: {0}', param('path'))],
	['file.exists', param => vscode.l10n.t('File already exists: {0}', param('path'))],
	['io.failed', param => vscode.l10n.t('File operation failed on {0} ({1}).', param('path'), param('kind'))],
	['path.empty', () => vscode.l10n.t('Path is empty.')],
	['path.control_char', param => vscode.l10n.t('Path contains a control character: {0}', param('path'))],
	['path.drive_or_scheme', param => vscode.l10n.t('Path has a drive letter or scheme: {0}', param('path'))],
	['path.backslash', param => vscode.l10n.t('Path contains a backslash: {0}', param('path'))],
	['path.absolute', param => vscode.l10n.t('Path must be relative: {0}', param('path'))],
	['path.parent_segment', param => vscode.l10n.t('Path contains a ".." segment: {0}', param('path'))],
	['vault.not_selected', () => vscode.l10n.t('No vault selected.')],
	['vault.not_obsidian', param => vscode.l10n.t('Not an Obsidian vault: {0}', param('path'))],
	['vault.unavailable', param => vscode.l10n.t('Vault unavailable: {0}', param('path'))],
	['config.invalid', param => vscode.l10n.t('Invalid vault configuration: {0}', param('path'))],
	['artifact.bad_path', param => vscode.l10n.t('Not a valid artifact path: {0}', param('path'))],
	['artifact.vars_invalid', param => vscode.l10n.t('Invalid variables in {0}.', param('path'))],
	['artifact.block_not_found', param => vscode.l10n.t('Block not found: {0}', param('block'))],
	['artifact.not_serializable', param => vscode.l10n.t('Artifact cannot be saved: {0}', param('reason'))],
	['artifact.unrepresentable', param => {
		const advice = UNREPRESENTABLE_ADVICE.get(param('field').replace(/^blocks\/\d+\//, 'blocks/'));
		return advice ? advice(param) : vscode.l10n.t('Field "{0}" cannot be represented: {1}', param('field'), param('reason'));
	}],
	['artifact.not_whole_file', param => vscode.l10n.t('{0} is not a whole-file artifact type.', param('type'))],
	['artifact.multi_block', param => vscode.l10n.t('Artifact has {0} blocks; one is required.', param('count'))],
	['artifact.is_index', () => vscode.l10n.t('This artifact is an index and cannot be written directly.')],
	['walk.limit', param => vscode.l10n.t('Vault scan limit exceeded: {0} (max {1}).', param('limit'), param('max'))],
	['naming.path_injection', param => vscode.l10n.t('"{0}" must not contain path separators.', param('field'))],
	['naming.empty', () => vscode.l10n.t('Name is empty.')],
	['naming.edge_space', () => vscode.l10n.t('Name must not start or end with a space.')],
	['naming.edge_dot', () => vscode.l10n.t('Name must not start or end with a dot.')],
	['naming.illegal_char', () => vscode.l10n.t('Name contains an illegal character.')],
	['naming.control_char', () => vscode.l10n.t('Name contains a control character.')],
	['naming.reserved', () => vscode.l10n.t('Name is reserved by the operating system.')],
	['naming.too_long', param => vscode.l10n.t('Name is too long (max {0}).', param('max'))],
	['naming.md_extension', () => vscode.l10n.t('Name must not end in .md.')],
	['naming.not_nfc', () => vscode.l10n.t('Name is not in Unicode NFC form.')],
	['vks.syntax', param => vscode.l10n.t('Variables syntax error at line {0}: {1}', param('line'), param('rule'))],
	['vks.indent', param => vscode.l10n.t('Variables indentation error at line {0}.', param('line'))],
	['vks.bad_key', param => vscode.l10n.t('Bad key "{1}" at line {0}.', param('line'), param('key'))],
	['vks.duplicate_key', param => vscode.l10n.t('Duplicate key "{1}" at line {0}.', param('line'), param('key'))],
	['vks.unsupported', param => vscode.l10n.t('Unsupported construct "{1}" at line {0}.', param('line'), param('construct'))],
	['vks.mixed_list', param => vscode.l10n.t('Mixed list items at line {0}.', param('line'))],
	['vks.inline_comment', param => vscode.l10n.t('Inline comment not allowed at line {0}.', param('line'))],
	['vks.control_char', param => vscode.l10n.t('Control character at line {0}.', param('line'))],
	['vks.limit', param => vscode.l10n.t('Variables limit exceeded at line {0}: {1} (max {2}).', param('line'), param('limit'), param('max'))],
	['vks.mixed_dialect', param => vscode.l10n.t('Mixed variables dialects at line {0}.', param('line'))],
	['vks.unrepresentable', param => vscode.l10n.t('Variable {0} cannot be represented: {1}', param('var'), param('reason'))],
]);
