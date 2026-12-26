# md-artifacts-client-lib-ts

Shared TypeScript package of the MD Artifacts VS Code extensions: the client of the `mda` engine
and the host code the extensions have in common.

| Entry point | Holds |
|---|---|
| `md-artifacts-client-lib-ts/core` | Engine client, on plain Node |
| `md-artifacts-client-lib-ts/features/<name>` | One opt-in feature: `variables`, `rendering` or `indexes` |
| `md-artifacts-client-lib-ts/vscode` | VS Code adapters: commands, prompts, messages, webviews and the base of an extension |
| `md-artifacts-client-lib-ts/html` | `Html` alone, on plain Node: for page parts that tests and scripts build without VS Code |
| `md-artifacts-client-lib-ts/vscode/messages/<name>` | The error texts of one feature |
| `md-artifacts-client-lib-ts/l10n/<name>.es.json` | Spanish texts, for the extension to merge into its own bundle |
| `md-artifacts-client-lib-ts/testing` | Design rules as tests; needs `typescript` 6 |

The library is built around stable contracts: an extension uses interfaces and domain types, and
adapters inside the package translate them for the engine. A new engine version changes the
adapters, not the code that imports this package.

## Install

The package is not on npm: an extension installs a tag of this repo, with pnpm.

```json
"dependencies": {
  "md-artifacts-client-lib-ts": "git+https://github.com/Nickinfinity/md-artifacts-client-lib-ts.git#v0.1.1"
}
```

The package compiles itself during the install, so pnpm refuses it at first and prints a key. Copy that line into
`pnpm-workspace.yaml` and install again. The key holds the commit, so every new tag needs a new one.

```yaml
allowBuilds:
  "md-artifacts-client-lib-ts@https://codeload.github.com/Nickinfinity/md-artifacts-client-lib-ts/tar.gz/<commit>": true
```

- **Do not link a local folder.** VS Code decides by the path of a file which extension calls it.
- **Spanish:** copy the entries of `l10n/client.es.json`, and of the file of each feature you use, into the
  `bundle.l10n.es.json` of the extension. Its `package.json` needs the `l10n` field.
- **The engine is not included:** `mda` 0.14 (protocol 2.4) must be on the `PATH` or in a setting of the extension.

Changes are in [`CHANGELOG.md`](https://github.com/Nickinfinity/md-artifacts-client-lib-ts/blob/develop/CHANGELOG.md).

See [`AGENTS.md`](AGENTS.md) for the design, the commands and the working rules.
