# md-artifacts-client-lib-ts

Shared TypeScript package of the MD Artifacts VS Code extensions: the client of the `mda` engine
and the host code the extensions have in common.

| Entry point | Holds |
|---|---|
| `md-artifacts-client-lib-ts/core` | Engine client, on plain Node |
| `md-artifacts-client-lib-ts/features/<name>` | One opt-in feature: `variables`, `rendering` or `indexes` |
| `md-artifacts-client-lib-ts/vscode` | VS Code adapters: commands, prompts, messages, webviews and the base of an extension |
| `md-artifacts-client-lib-ts/vscode/messages/<name>` | The error texts of one feature |
| `md-artifacts-client-lib-ts/l10n/<name>.es.json` | Spanish texts, for the extension to merge into its own bundle |
| `md-artifacts-client-lib-ts/testing` | Design rules as tests; needs `typescript` 6 |

The library is built around stable contracts: an extension uses interfaces and domain types, and
adapters inside the package translate them for the engine. A new engine version changes the
adapters, not the code that imports this package.

See [`AGENTS.md`](AGENTS.md) for the design, the commands and the working rules.
