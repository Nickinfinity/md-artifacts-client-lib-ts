import type { Clock } from '../../src/core/engine/clock.js';

/**
 * A clock that moves only when a test says so.
 *
 * Pattern: Strategy (test double)
 *
 * @example
 * const clock = new FakeClock();
 * clock.time = 60_000;
 */
export class FakeClock implements Clock {
	time = 0;
	readonly sleeps: number[] = [];

	/**
	 * Takes how a sleep ends.
	 *
	 * @param wake - Gives the promise of each sleep; at once by default.
	 * @example
	 * new FakeClock(() => new Promise(() => {})); // never wakes
	 */
	constructor(private readonly wake: (ms: number) => Promise<void> = () => Promise.resolve()) {}

	/** @inheritdoc */
	now(): number {
		return this.time;
	}

	/** @inheritdoc */
	sleep(ms: number): Promise<void> {
		this.sleeps.push(ms);
		return this.wake(ms);
	}
}
