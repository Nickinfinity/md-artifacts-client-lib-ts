/**
 * Time, as the classes here see it: a test passes its own.
 *
 * Pattern: Strategy (port)
 *
 * @example
 * const frozen: Clock = { now: () => 0, sleep: () => Promise.resolve() };
 */
export interface Clock {
	/**
	 * The current time.
	 *
	 * @returns Milliseconds.
	 * @example
	 * const started = clock.now();
	 */
	now(): number;
	/**
	 * Waits.
	 *
	 * @param ms - Milliseconds.
	 * @returns Resolves when they passed.
	 * @example
	 * await clock.sleep(1000);
	 */
	sleep(ms: number): Promise<void>;
}
