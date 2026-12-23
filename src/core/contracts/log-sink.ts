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
	 * file content, except in a line that starts with `mda: `: that is the engine's own stderr,
	 * which may hold both under `--debug=trace`.
	 *
	 * @param line - The line.
	 * @example
	 * sink.write('engine started');
	 */
	write(line: string): void;
}
