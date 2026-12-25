import { defineConfig } from '@vscode/test-cli';

export default defineConfig({
	files: 'dist/test/vscode/**/*.test.js',
	// macOS caps unix socket paths at 103 chars; the default folder under this repo is longer.
	launchArgs: ['--user-data-dir=/tmp/mda-lib-vsct'],
	// Keeps the developer's real default vault out of the test host.
	env: { MDA_CONFIG_DIR: '/tmp/mda-lib-cfg' },
});
