# Code map

Where each behaviour lives: the folders, what they hold and the classes in them. Search here before
you add a class. The rules behind the layout are in [`AGENTS.md`](AGENTS.md).

`test/testing/code-map.test.ts` compares [What exists](#what-exists) with `src/`: a class that is
missing here, or a row whose class is gone, fails the gate. Data types and constants are not listed.

## I want to …

| Task | Start at |
|---|---|
| start the `mda` process, or change how it is found | `NodeProcessSpawner`, `SettingStep`, `PathStep` |
| change how requests and replies travel | `NdjsonSession` |
| change what happens when the engine crashes or restarts | `EngineSupervisor` and its states |
| change which engine versions are accepted | `HandshakeCheck` |
| follow a change of the CLI's wire | `src/core/engine/ops.ts`, then the adapter in `gateways/` or `features/` |
| read or write a note | `ArtifactGateway`, its adapter `EngineArtifactGateway` |
| ask what an artifact type can do | `KindCatalog` |
| add an opt-in contract | a folder in `src/core/features/`, as `indexes/` does it |
| handle a path inside the vault | `VaultPath` |
| check an untrusted value | `ShapeGuard` |
| map a fence, language id or file extension | `LanguageCatalog` |
| show an engine error, or change its text | `ErrorPresenter`, `MessageCatalog`, `src/vscode/messages/` |
| show a page in a panel or a view | `WebviewSurface`, `HtmlView` |
| handle a message of a page | `MessageHandler`, `MessageRouter` |
| start an extension | `ExtensionApp` |
| put untrusted text into HTML or a script | `Html` |
| put untrusted text into a message | `DisplayText` |
| test an adapter without the engine | `FakeEngineClient` |
| test the session without the engine | `FakeEngineProcess` |
| add a design rule | a `SourceRule` in `src/testing/rules/` |

## Folders

| Folder | Holds | State |
|---|---|---|
| `src/core/contracts/` | What a consumer may depend on: interfaces, domain types, errors | started |
| `src/core/vault/` | Paths and note references inside a vault | done |
| `src/core/language/` | Language names, fences and file extensions | done |
| `src/core/shape/` | Shape checks on untrusted values; internal | done |
| `src/core/engine/` | The process, the session, the supervisor and the wire types; internal | done |
| `src/core/gateways/` | One adapter per shared contract; internal | done |
| `src/core/features/<name>/` | Opt-in parts, one entry point each | started |
| `src/core/client/` | `MdaClient` and its factory | done |
| `src/core/kinds/` | Facts of each artifact type | done |
| `src/core/write/` | Writes guarded against conflicts | done |
| `src/vscode/` | VS Code side: commands, webviews, prompts, log, watcher | done |
| `l10n/` | The Spanish texts, one file per message table | done |
| `src/testing/` | Test doubles that consumers may use | started |
| `src/testing/rules/` | The design rules, run as tests | done |
| `test/` | Suites, in the same folders as `src/` | — |
| `test/support/` | Helpers of this repo's own tests | — |
| `test/consumer/` | The check of what a consumer gets from a commit or a tag | — |
| `test/fixtures/engine/` | Replies recorded from the engine | — |

## What exists

### `src/core/contracts/`

| Name | File | Does |
|---|---|---|
| `EngineRequestError` | `request-error.ts` | The only error a request rejects with: a code and its params |
| `LogSink` | `log-sink.ts` | Port: receives one log line |
| `VaultGateway` | `vault-gateway.ts` | Contract: which vault is selected |
| `TypesGateway` | `types-gateway.ts` | Contract: which artifact types the vault uses |
| `ArtifactGateway` | `artifact-gateway.ts` | Contract: list, read, create, update, patch and delete notes |
| `RequestPort` | `request-port.ts` | Port: sends one request for a feature's adapter |
| `Feature` | `feature.ts` | Builds one opt-in contract |

### `src/core/vault/`

| Name | File | Does |
|---|---|---|
| `VaultPath` | `vault-path.ts` | A path contained in its vault |
| `NoteRef` | `note-ref.ts` | A note in the state last read: its path and hash |
| `SessionVault` | `session-vault.ts` | Which vault this window works on, and who wants to know |

### `src/core/language/`

| Name | File | Does |
|---|---|---|
| `LanguageCatalog` | `language-catalog.ts` | Looks up aliases, fences and file extensions |

### `src/core/shape/`

| Name | File | Does |
|---|---|---|
| `ShapeGuard` | `shape-guard.ts` | Says whether an untrusted value has a shape |

### `src/core/engine/`

| Name | File | Does |
|---|---|---|
| `EngineClient` | `engine-client.ts` | The one door to the engine: sends a request |
| `EngineSupervisor` | `engine-supervisor.ts` | Keeps one engine alive over crashes, restarts and the end |
| `EngineContext` | `engine-states.ts` | What a state may ask of the supervisor |
| `EngineState` | `engine-states.ts` | What a request does in the current phase |
| `StoppedState` | `engine-states.ts` | No engine: a request starts one |
| `WaitingState` | `engine-states.ts` | Base of the two states in which requests wait |
| `StartingState` | `engine-states.ts` | Requests wait for the handshake |
| `ReadyState` | `engine-states.ts` | Requests go to the session |
| `RestartingState` | `engine-states.ts` | The next request waits, then starts a new engine |
| `DeadState` | `engine-states.ts` | Every request gets the final error, until a restart |
| `ClosedState` | `engine-states.ts` | Every request gets `client.closed`, for good |
| `TracingEngineClient` | `tracing-engine-client.ts` | Logs the method and duration of each request |
| `NdjsonSession` | `ndjson-session.ts` | Turns lines into requests and replies |
| `LineSplitter` | `line-splitter.ts` | Cuts a text stream into lines |
| `HandshakeCheck` | `handshake-check.ts` | Accepts or refuses the engine's first reply |
| `RetryPolicy` | `retry-policy.ts` | Says how long to wait after a failure, or to stop |
| `BinaryLocator` | `binary-locator.ts` | Finds the `mda` binary, or passes on |
| `SettingStep` | `binary-locator.ts` | Uses the configured path |
| `PathStep` | `binary-locator.ts` | Searches `PATH` |
| `ExecutableProbe` | `binary-locator.ts` | Port: says whether a file can be executed |
| `NodeExecutableProbe` | `node-executable-probe.ts` | Answers that from the file system |
| `EngineProcess` | `process.ts` | A running engine: its pipes, its end, how to kill it |
| `ProcessSpawner` | `process.ts` | Port: starts an engine process |
| `NodeProcessSpawner` | `node-process-spawner.ts` | Starts it without a shell; the only user of `child_process` |
| `NodeEngineProcess` | `node-process-spawner.ts` | A child process as an `EngineProcess` |
| `Clock` | `clock.ts` | Port: tells the time and waits |
| `SystemClock` | `system-clock.ts` | The time of this machine |

### `src/core/gateways/`

| Name | File | Does |
|---|---|---|
| `ReplyGuard` | `reply-guard.ts` | Sends the requests of one adapter and refuses a reply of another shape |
| `WireShape` | `wire-shape.ts` | Checks the wire shapes that several adapters read |
| `NoteTranslator` | `note-translator.ts` | Translates the parts of a note that several adapters share |
| `EngineVaultGateway` | `engine-vault-gateway.ts` | Adapter of `VaultGateway` |
| `EngineTypesGateway` | `engine-types-gateway.ts` | Adapter of `TypesGateway` |
| `EngineArtifactGateway` | `engine-artifact-gateway.ts` | Adapter of `ArtifactGateway` |

### `src/core/kinds/`

| Name | File | Does |
|---|---|---|
| `KindCatalog` | `kind-catalog.ts` | The facts of each artifact type, without naming one |

### `src/core/write/`

| Name | File | Does |
|---|---|---|
| `ConflictPrompt` | `conflict-prompt.ts` | Port: asks the user about a changed or existing file |
| `ErrorReporter` | `error-reporter.ts` | Port: tells the user about an engine error |
| `GuardedWrite` | `guarded-write.ts` | Runs one write; a conflict is asked about, never sent again |
| `GuardedCreate` | `guarded-write.ts` | Creates a note, and replaces a file in its way after a yes |

### `src/core/client/`

| Name | File | Does |
|---|---|---|
| `MdaClient` | `mda-client.ts` | All a consumer holds |
| `EngineMdaClient` | `engine-mda-client.ts` | That client over one engine |
| `MdaClientFactory` | `mda-client-factory.ts` | Builds a client from plain settings |

### `src/core/features/`

| Name | File | Does |
|---|---|---|
| `VariablesGateway` | `variables/variables-gateway.ts` | Contract: variables files and their sets |
| `EngineVariablesGateway` | `variables/engine-variables-gateway.ts` | Its adapter |
| `VariablesFeature` | `variables/variables-feature.ts` | Adds it to a client |
| `RenderGateway` | `rendering/rendering-gateway.ts` | Contract: a note as its final text or file |
| `EngineRenderGateway` | `rendering/engine-render-gateway.ts` | Its adapter |
| `RenderingFeature` | `rendering/rendering-feature.ts` | Adds it to a client |
| `IndexGateway` | `indexes/indexes-gateway.ts` | Contract: the steps of an index note |
| `EngineIndexGateway` | `indexes/engine-index-gateway.ts` | Its adapter |
| `IndexFeature` | `indexes/index-feature.ts` | Adds it to a client |

### `src/testing/`

| Name | File | Does |
|---|---|---|
| `FakeEngineProcess` | `fake-engine-process.ts` | An engine in memory that speaks the wire |
| `FakeEngineClient` | `fake-engine-client.ts` | Answers requests from a table, for the test of an adapter |
| `EngineContractSuite` | `engine-contract-suite.ts` | One set of checks for any client, over every artifact type |

### `src/testing/rules/`

| Name | File | Does |
|---|---|---|
| `RuleReport` | `rule-report.ts` | Runs the rules over a source tree |
| `SourceUnit` | `source-unit.ts` | One source file: syntax tree, imports, doc comments |
| `SourceRule` | `source-rule.ts` | What a design rule implements |
| `LayerRule` | `layer-rule.ts` | Refuses an import that a layer may not make |
| `OneDoorRule` | `one-door-rule.ts` | Refuses a module or string outside its owners |
| `ModuleStateRule` | `module-state-rule.ts` | Refuses mutable state in a module or static field |
| `LooseFunctionRule` | `loose-function-rule.ts` | Refuses an exported function that no class owns |
| `PatternDocRule` | `pattern-doc-rule.ts` | Asks for a `Pattern:` line on each class and interface |
| `DocCommentRule` | `doc-comment-rule.ts` | Asks for a complete doc comment |

### `src/vscode/`

| Name | File | Does |
|---|---|---|
| `CommandRegistry` | `command-registry.ts` | Registers the commands and reports their engine errors |
| `DisplayText` | `display-text.ts` | Untrusted text made fit for one line of a message; internal |
| `ErrorPresenter` | `error-presenter.ts` | Shows an engine error with its hint or Restart |
| `ExtensionApp` | `extension-app.ts` | The life of an extension: build, register, start, dispose |
| `HtmlView` | `html-view.ts` | Writes one page or a part of one |
| `Html` | `html.ts` | Escapes text and script strings; style links and nonces |
| `MessageCatalog` | `message-catalog.ts` | Finds the text of an engine code |
| `MessageHandler` | `message-handler.ts` | Handles one kind of message from a page |
| `MessageRouter` | `message-router.ts` | Checks what a page sends and finds its handler |
| `ModalConflictPrompt` | `modal-conflict-prompt.ts` | Asks about a changed or existing file |
| `OutputChannelLog` | `output-channel-log.ts` | Writes log lines to one output channel |
| `ConfirmPrompt` | `ports.ts` | Port: asks one modal question |
| `Notifier` | `ports.ts` | Port: shows a message with actions |
| `UserCommand` | `ports.ts` | Port: one command of an extension |
| `VaultWatcher` | `vault-watcher.ts` | Tells that notes of the vault changed |
| `VsConfirmPrompt` | `vs-confirm-prompt.ts` | A modal dialog of VS Code |
| `VsNotifier` | `vs-notifier.ts` | Messages of VS Code, without links |
| `WebviewChannel` | `webview-channel.ts` | Sends to a page, and waits while it is hidden |
| `WebviewScripts` | `webview-scripts.ts` | Script parts that webviews share |
| `WebviewSurface` | `webview-surface.ts` | One screen in a panel or a view; the only writer of its page |

The texts are tables in `src/vscode/messages/`, one per feature; their Spanish is in `l10n/`.

## What comes next

Names may still change. A class moves up to [What exists](#what-exists) in the commit that lands it.

| Folder | Classes | Will do |
|---|---|---|
| `src/core/features/leetcode/` | `LeetCodeGateway`, `EngineLeetCodeGateway`, `LeetCodeFeature` | Comes with the cutover of the LeetCode extension |
