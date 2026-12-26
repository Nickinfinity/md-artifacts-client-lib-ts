# Changelog

Versions follow [Semantic Versioning](https://semver.org). While on `0.x`, a breaking change raises the minor version.
Each version is a git tag `vMAJOR.MINOR.PATCH`.

## 0.1.1

- **`./html`:** new entry point for `Html` alone. It loads on plain Node; `./vscode` still exports the same class.

## 0.1.0

First release, for engine protocol 2.4 (`mda` 0.14).

- **`./core`:** `MdaClientFactory` builds an `MdaClient`: vault, types, artifacts and the facts of each artifact type,
  over one engine process that is restarted after a crash. Also guarded writes (`GuardedWrite`, `GuardedCreate`),
  vault paths, and language names.
- **`./features/variables`, `./features/rendering`, `./features/indexes`:** opt-in parts, added with `MdaClient.use`.
- **`./vscode`:** commands, prompts, error messages, log, vault watcher, HTML escaping, webviews with their message
  router, and `ExtensionApp`, the base of an extension.
- **`./vscode/messages/<name>` and `./l10n/<name>.es.json`:** the error texts of one feature, and the Spanish texts.
- **`./testing`:** the design rules as tests, engine doubles and the contract suite. Needs `typescript` 6.
