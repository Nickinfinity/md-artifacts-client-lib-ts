/**
 * Receives log lines.
 *
 * Pattern: Strategy (port)
 *
 * @example
 * const sink: LogSink = { write: line => console.log(line) };
 */
export interface LogSink {
	/**
	 * Takes one line, without its line break. Must not throw. Never receives a variable value or
	 * file content.
	 *
	 * @param line - The line.
	 * @example
	 * sink.write('engine started');
	 */
	write(line: string): void;
}
