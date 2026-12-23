# md-artifacts-client-lib-ts

Shared TypeScript package of the MD Artifacts VS Code extensions: the client of the `mda` engine
and the host code the extensions have in common.

| Entry point | Holds |
|---|---|
| `md-artifacts-client-lib-ts/core` | Engine client, on plain Node (not written yet) |
| `md-artifacts-client-lib-ts/vscode` | VS Code adapters (not written yet) |
| `md-artifacts-client-lib-ts/testing` | Design rules as tests; needs `typescript` 6 |

The library is built around stable contracts: an extension uses interfaces and domain types, and
adapters inside the package translate them for the engine. A new engine version changes the
adapters, not the code that imports this package.

See [`AGENTS.md`](AGENTS.md) for the design, the commands and the working rules.
