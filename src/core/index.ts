export type { MdaClient } from './client/mda-client.js';
export { MdaClientFactory, type MdaClientSettings } from './client/mda-client-factory.js';
export type { ArtifactGateway } from './contracts/artifact-gateway.js';
export type { Feature } from './contracts/feature.js';
export type { Kind, KindContext } from './contracts/kind.js';
export type { LogSink } from './contracts/log-sink.js';
export type {
	Note, NoteBlock, NoteDraft, NoteEntry, NoteLayout, NoteListing, NoteProperties, NoteVariable, VariableRecord, VariableValue, VariableValues,
} from './contracts/note.js';
export { EngineRequestError, type ClientErrorCode, type EngineErrorData } from './contracts/request-error.js';
export type { RequestPort } from './contracts/request-port.js';
export type { TypesGateway, TypeStatus } from './contracts/types-gateway.js';
export type { VaultGateway, VaultReport } from './contracts/vault-gateway.js';
export { KindCatalog, type KindRow } from './kinds/kind-catalog.js';
export { LanguageCatalog } from './language/language-catalog.js';
export { LANGUAGE_TABLES, type LanguageTables } from './language/language-tables.js';
export { NoteRef } from './vault/note-ref.js';
export { SessionVault } from './vault/session-vault.js';
export { VaultPath } from './vault/vault-path.js';
export type { ConflictPrompt } from './write/conflict-prompt.js';
export type { ErrorReporter } from './write/error-reporter.js';
export { GuardedCreate, GuardedWrite, type WriteOutcome } from './write/guarded-write.js';
