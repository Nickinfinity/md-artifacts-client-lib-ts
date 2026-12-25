import * as path from 'node:path';

/**
 * Outcome of looking for the `mda` binary.
 *
 * Value Object
 *
 * @example
 * const miss: LocateResult = { kind: 'not-found' };
 */
export type LocateResult =
	| { readonly kind: 'found'; readonly path: string }
	| { readonly kind: 'invalid-setting'; readonly path: string }
	| { readonly kind: 'not-found' };

/**
 * One link of the lookup for the `mda` binary: it answers, or passes on to the next.
 *
 * Pattern: Chain of Responsibility (handler)
 *
 * @example
 * const result = locator.locate();
 */
export interface BinaryLocator {
	/**
	 * Looks for the binary.
	 *
	 * @returns What was found; a `found` path is always absolute and executable.
	 * @example
	 * locator.locate(); // { kind: 'found', path: '/usr/bin/mda' }
	 */
	locate(): LocateResult;
}

/**
 * Says whether a path is an executable file. Never throws; `absPath` is always absolute.
 *
 * Pattern: Adapter (port)
 *
 * @example
 * const probe: ExecutableProbe = { isExecutable: p => p === '/usr/bin/mda' };
 */
export interface ExecutableProbe {
	/**
	 * Checks one path.
	 *
	 * @param absPath - An absolute path.
	 * @returns `true` only for an executable file.
	 * @example
	 * probe.isExecutable('/usr/bin/mda'); // true
	 */
	isExecutable(absPath: string): boolean;
}

/**
 * Picks the path rules of the target platform, which need not be the host's.
 *
 * @param platform - Target platform.
 * @returns `path.win32` for `win32`, else `path.posix`.
 * @example
 * pathRules('linux').delimiter; // ':'
 */
function pathRules(platform: NodeJS.Platform): typeof path.posix {
	return platform === 'win32' ? path.win32 : path.posix;
}

/**
 * Uses the configured path. A bad one stops the chain: it is never silently skipped.
 *
 * Pattern: Chain of Responsibility (concrete)
 *
 * @example
 * new SettingStep('/opt/mda', 'linux', probe, pathStep).locate();
 */
export class SettingStep implements BinaryLocator {
	/**
	 * Takes the setting and what to ask when it is unset.
	 *
	 * @param setting - The configured path, `''` when unset.
	 * @param platform - Target platform, selects the path rules.
	 * @param probe - The filesystem check.
	 * @param next - Asked only when `setting` is `''`.
	 * @example
	 * new SettingStep('', 'darwin', probe, pathStep);
	 */
	constructor(
		private readonly setting: string,
		private readonly platform: NodeJS.Platform,
		private readonly probe: ExecutableProbe,
		private readonly next: BinaryLocator,
	) {}

	/**
	 * @inheritdoc
	 *
	 * @returns `invalid-setting` for a relative or non-executable setting.
	 * @example
	 * step.locate();
	 */
	locate(): LocateResult {
		if (this.setting === '') {
			return this.next.locate();
		}
		const ok = pathRules(this.platform).isAbsolute(this.setting) && this.probe.isExecutable(this.setting);
		return { kind: ok ? 'found' : 'invalid-setting', path: this.setting };
	}
}

/**
 * Searches the absolute entries of `PATH`. Relative and empty entries are ignored
 * (cwd binary planting); win32 tries `mda.exe` only, no `PATHEXT`, since
 * `.cmd`/`.bat` cannot be spawned without a shell.
 *
 * Pattern: Chain of Responsibility (concrete)
 *
 * @example
 * new PathStep('/usr/bin', 'linux', probe).locate();
 */
export class PathStep implements BinaryLocator {
	/**
	 * Takes the `PATH` value and an optional next link.
	 *
	 * @param envPath - The `PATH` variable, if any.
	 * @param platform - Target platform, selects the path rules and the file name.
	 * @param probe - The filesystem check.
	 * @param next - Asked on a miss; without it a miss is `not-found`.
	 * @example
	 * new PathStep(process.env.PATH, process.platform, probe);
	 */
	constructor(
		private readonly envPath: string | undefined,
		private readonly platform: NodeJS.Platform,
		private readonly probe: ExecutableProbe,
		private readonly next?: BinaryLocator,
	) {}

	/**
	 * @inheritdoc
	 *
	 * @returns The first hit, else what `next` says, else `not-found`.
	 * @example
	 * step.locate();
	 */
	locate(): LocateResult {
		const rules = pathRules(this.platform);
		const bin = this.platform === 'win32' ? 'mda.exe' : 'mda';
		for (const dir of (this.envPath ?? '').split(rules.delimiter)) {
			if (!rules.isAbsolute(dir)) {
				continue;
			}
			const candidate = rules.join(dir, bin);
			if (this.probe.isExecutable(candidate)) {
				return { kind: 'found', path: candidate };
			}
		}
		return this.next?.locate() ?? { kind: 'not-found' };
	}
}
