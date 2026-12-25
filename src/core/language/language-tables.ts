/**
 * The language data a `LanguageCatalog` reads.
 *
 * Pattern: Value Object
 *
 * @example
 * const tables: LanguageTables = LANGUAGE_TABLES;
 */
export interface LanguageTables {
	/** Lower-case fence shorthand to canonical `languageId`. */
	readonly alias: Readonly<Record<string, string>>;
	/**
	 * Canonical `languageId` to fence info-string, only where they need saying. It is the partial
	 * inverse of `alias`: a full one would write shorthand such as `py3` into a fence.
	 */
	readonly fence: Readonly<Record<string, string>>;
	/** Canonical `languageId` (never a fence string) to file extension, without the dot. */
	readonly extension: Readonly<Record<string, string>>;
	/** Lower-case fence info-strings that name no language. */
	readonly genericFences: ReadonlySet<string>;
}

/** The default tables, frozen. */
export const LANGUAGE_TABLES: LanguageTables = Object.freeze({
	alias: Object.freeze({
		js: 'javascript',
		node: 'javascript',
		mjs: 'javascript',
		cjs: 'javascript',
		jsx: 'javascriptreact',
		ts: 'typescript',
		tsx: 'typescriptreact',
		py: 'python',
		py3: 'python',
		rb: 'ruby',
		rs: 'rust',
		golang: 'go',
		sh: 'shellscript',
		shell: 'shellscript',
		bash: 'shellscript',
		zsh: 'shellscript',
		yml: 'yaml',
		md: 'markdown',
		'c++': 'cpp',
		'c#': 'csharp',
		cs: 'csharp',
		kt: 'kotlin',
		// `objc`/`objcpp` are fence strings; the `languageId`s are the long names.
		objc: 'objective-c',
		objcpp: 'objective-cpp',
		ps1: 'powershell',
		htm: 'html',
	}),
	fence: Object.freeze({
		typescriptreact: 'tsx',
		javascriptreact: 'jsx',
		shellscript: 'bash',
		dockerfile: 'dockerfile',
		'objective-c': 'objc',
		'objective-cpp': 'objcpp',
	}),
	extension: Object.freeze({
		javascript: 'js',
		javascriptreact: 'jsx',
		typescript: 'ts',
		typescriptreact: 'tsx',
		python: 'py',
		ruby: 'rb',
		rust: 'rs',
		go: 'go',
		java: 'java',
		csharp: 'cs',
		cpp: 'cpp',
		c: 'c',
		kotlin: 'kt',
		swift: 'swift',
		php: 'php',
		shellscript: 'sh',
		powershell: 'ps1',
		yaml: 'yml',
		json: 'json',
		html: 'html',
		css: 'css',
		scss: 'scss',
		sql: 'sql',
		markdown: 'md',
		xml: 'xml',
		'objective-c': 'm',
		'objective-cpp': 'mm',
		dockerfile: 'dockerfile',
		plaintext: 'txt',
	}),
	genericFences: new Set(['', 'code']),
});
