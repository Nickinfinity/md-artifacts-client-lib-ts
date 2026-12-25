import type { LogSink } from '../../src/core/contracts/log-sink.js';

/**
 * Keeps the log lines for a test to read.
 *
 * Pattern: Strategy (test double)
 *
 * @example
 * const log = new MemoryLog();
 */
export class MemoryLog implements LogSink {
	readonly lines: string[] = [];

	/** @inheritdoc */
	write(line: string): void {
		this.lines.push(line);
	}
}
