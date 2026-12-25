import * as vscode from 'vscode';
import type { LogSink } from '../core/contracts/log-sink.js';

/**
 * Writes log lines to one output channel, which appears with the first line.
 *
 * Pattern: Adapter
 *
 * @example
 * const log = new OutputChannelLog('My extension: engine');
 */
export class OutputChannelLog implements LogSink, vscode.Disposable {
	private channel: vscode.OutputChannel | undefined;
	private disposed = false;

	/**
	 * Takes the name. Creates nothing yet.
	 *
	 * @param name - What the user sees in the list of channels.
	 * @example
	 * new OutputChannelLog('My extension: engine');
	 */
	constructor(private readonly name: string) {}

	/** Drops the line after `dispose`, and when VS Code refuses it. @inheritdoc */
	write(line: string): void {
		if (this.disposed) { return; }
		try {
			this.channel ??= vscode.window.createOutputChannel(this.name);
			this.channel.appendLine(line);
		} catch {
			// A closed channel throws, and `engine exited` can come late. LogSink must not throw.
		}
	}

	/** Closes the channel for good. @inheritdoc */
	dispose(): void {
		this.disposed = true;
		this.channel?.dispose();
	}
}
