import { EngineRequestError, MdaClientFactory } from 'md-artifacts-client-lib-ts/core';
import { VariablesFeature } from 'md-artifacts-client-lib-ts/features/variables';
import { CLIENT_MESSAGES, MessageCatalog } from 'md-artifacts-client-lib-ts/vscode';
import { VARIABLES_MESSAGES } from 'md-artifacts-client-lib-ts/vscode/messages/variables';

/**
 * Asks a feature for something while there is no engine.
 *
 * @returns The text of that error, then one text of the feature.
 * @example
 * await activate(); // ['No se encontró el ejecutable del motor.', 'Título no válido.']
 */
export async function activate(): Promise<readonly string[]> {
	const client = new MdaClientFactory({
		enginePath: '', searchPath: undefined, platform: process.platform, debug: 'off', requiredKinds: [], log: { write: () => undefined },
	}).create();
	const catalog = new MessageCatalog([CLIENT_MESSAGES, VARIABLES_MESSAGES]);
	const error: unknown = await client.use(new VariablesFeature()).list().catch((reason: unknown) => reason);
	client.dispose();
	if (!(error instanceof EngineRequestError)) { throw new Error(`no engine error: ${String(error)}`); }
	return [catalog.error(error.data), catalog.error({ code: 'vars.bad_title', params: {} })];
}
