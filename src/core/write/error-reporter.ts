import type { EngineRequestError } from '../contracts/request-error.js';

/**
 * Tells the user about an engine error.
 *
 * Pattern: Strategy (port)
 *
 * @example
 * const errors: ErrorReporter = { report: error => log.write(error.data.code) };
 */
export interface ErrorReporter {
	/**
	 * Shows the error. Returns at once, before the user has closed the message, and never throws.
	 *
	 * @param error - The error; its params are untrusted text.
	 * @example
	 * errors.report(error);
	 */
	report(error: EngineRequestError): void;
}
