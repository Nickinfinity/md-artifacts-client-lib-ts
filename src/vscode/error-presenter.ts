import * as vscode from 'vscode';
import type { EngineRequestError } from '../core/contracts/request-error.js';
import type { ErrorReporter } from '../core/write/error-reporter.js';
import type { MessageCatalog } from './message-catalog.js';
import type { Notifier } from './ports.js';

/** Codes that mean the engine was not found where it was looked for. */
const INSTALLABLE: ReadonlySet<string> = new Set(['client.not_found', 'client.invalid_path']);
/** Codes that leave the client failing until a restart, which locates the engine again. */
const RESTARTABLE: ReadonlySet<string> = new Set([...INSTALLABLE, 'client.unavailable', 'client.incompatible']);

/**
 * Shows an engine error with what the user can do about it.
 *
 * Pattern: Adapter
 *
 * @example
 * const errors = new ErrorPresenter(notifier, catalog, 'cargo install mda', () => client.restart());
 */
export class ErrorPresenter implements ErrorReporter {
	/**
	 * Takes what it shows and what it offers.
	 *
	 * @param notifier - Shows the message.
	 * @param catalog - Finds its text.
	 * @param installCommand - What installs the engine, shown as it is.
	 * @param restart - Starts the engine again.
	 * @example
	 * new ErrorPresenter(notifier, catalog, 'cargo install mda', () => client.restart());
	 */
	constructor(
		private readonly notifier: Notifier,
		private readonly catalog: MessageCatalog,
		private readonly installCommand: string,
		private readonly restart: () => void,
	) {}

	/** @inheritdoc */
	report(error: EngineRequestError): void {
		// Not awaited, so an open toast stalls nobody; `show` is async, so a synchronous throw lands here too.
		void this.show(error).catch(() => undefined);
	}

	/**
	 * Shows the message and does what the user picks.
	 *
	 * @param error - The error.
	 * @returns Resolves once the message is gone.
	 * @example
	 * await this.show(error);
	 */
	private async show(error: EngineRequestError): Promise<void> {
		const { code } = error.data;
		const text = this.catalog.error(error.data);
		const message = INSTALLABLE.has(code) ? vscode.l10n.t('{0} Install: {1}', text, this.installCommand) : text;
		const restart = vscode.l10n.t('Restart engine');
		const picked = await this.notifier.error(message, ...(RESTARTABLE.has(code) ? [restart] : []));
		if (picked === restart) {
			this.restart();
		}
	}
}
