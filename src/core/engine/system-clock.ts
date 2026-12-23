import type { Clock } from './clock.js';

/**
 * The time of this machine.
 *
 * Pattern: Strategy (concrete)
 *
 * @example
 * const retry = new RetryPolicy(new SystemClock());
 */
export class SystemClock implements Clock {
	/** @inheritdoc */
	now(): number { return Date.now(); }
	/** @inheritdoc */
	sleep(ms: number): Promise<void> { return new Promise(resolve => { setTimeout(resolve, ms); }); }
}
