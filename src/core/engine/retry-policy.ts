import type { Clock } from './clock.js';

/**
 * How long to back off after each failure, and for how long a failure counts.
 *
 * Pattern: Value Object
 *
 * @example
 * const once: RetryLimits = { backoffMs: [0], windowMs: 60_000 };
 */
export interface RetryLimits { readonly backoffMs: readonly number[]; readonly windowMs: number }

/** Three restarts inside a minute; one more failure stops. */
export const DEFAULT_RETRY_LIMITS: RetryLimits = {
	backoffMs: [0, 1000, 5000], // ponytail: fixed schedule; jitter if many windows ever matter
	windowMs: 60_000,
};

/**
 * Answers how long to wait before the next start, or that there is none.
 *
 * Pattern: Strategy
 *
 * @example
 * const retry = new RetryPolicy(clock);
 */
export class RetryPolicy {
	private failures: readonly number[] = [];

	/**
	 * Takes the time source and the limits.
	 *
	 * @param clock - Where "now" comes from.
	 * @param limits - Backoff steps and window.
	 * @example
	 * new RetryPolicy(clock, { backoffMs: [0], windowMs: 1000 });
	 */
	constructor(
		private readonly clock: Pick<Clock, 'now'>,
		private readonly limits: RetryLimits = DEFAULT_RETRY_LIMITS,
	) {}

	/**
	 * Counts one failure, at the current time.
	 *
	 * @example
	 * retry.recordFailure();
	 */
	recordFailure(): void {
		this.failures = [...this.recent(), this.clock.now()];
	}

	/**
	 * Reads the wait from the failures still inside the window. Changes nothing.
	 *
	 * @returns The wait in milliseconds, or `'stop'` when there are more failures than steps.
	 * @example
	 * retry.next(); // 0 before any failure
	 */
	next(): number | 'stop' {
		const count = this.recent().length;
		if (count > this.limits.backoffMs.length) {
			return 'stop';
		}
		return this.limits.backoffMs[count - 1] ?? 0;
	}

	/**
	 * Forgets all failures.
	 *
	 * @example
	 * retry.reset();
	 */
	reset(): void {
		this.failures = [];
	}

	/**
	 * The failures still inside the window.
	 *
	 * @returns Their timestamps, oldest first.
	 * @example
	 * this.recent().length;
	 */
	private recent(): readonly number[] {
		const now = this.clock.now();
		return this.failures.filter(at => now - at < this.limits.windowMs);
	}
}
