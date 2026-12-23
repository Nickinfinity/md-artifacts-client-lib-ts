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
| handle a path inside the vault | `VaultPath` |
| check an untrusted value | `ShapeGuard` |
| map a fence, language id or file extension | `LanguageCatalog` |
| test without the engine | `FakeEngineProcess` |
| add a design rule | a `SourceRule` in `src/testing/rules/` |

## Folders

| Folder | Holds | State |
|---|---|---|
| `src/core/contracts/` | What a consumer may depend on: interfaces, domain types, errors | started |
| `src/core/vault/` | Paths and note references inside a vault | started |
| `src/core/language/` | Language names, fences and file extensions | done |
| `src/core/shape/` | Shape checks on untrusted values; internal | done |
| `src/core/engine/` | The process, the session, the supervisor and the wire types; internal | done |
| `src/core/gateways/` | One adapter per shared contract; internal | planned |
| `src/core/features/<name>/` | Opt-in parts, one entry point each | planned |
| `src/core/client/` | `MdaClient` and its factory | planned |
| `src/core/kinds/` | Facts of each artifact type | planned |
| `src/core/write/` | Writes guarded against conflicts | planned |
| `src/vscode/` | VS Code side: commands, webviews, prompts, log, watcher | planned |
| `src/testing/` | Test doubles that consumers may use | started |
| `src/testing/rules/` | The design rules, run as tests | done |
| `test/` | Suites, in the same folders as `src/` | — |
| `test/support/` | Helpers of this repo's own tests | — |
| `test/fixtures/engine/` | Replies recorded from the engine | — |

## What exists

### `src/core/contracts/`

| Name | File | Does |
|---|---|---|
| `EngineRequestError` | `request-error.ts` | The only error a request rejects with: a code and its params |
| `LogSink` | `log-sink.ts` | Port: receives one log line |

### `src/core/vault/`

| Name | File | Does |
|---|---|---|
| `VaultPath` | `vault-path.ts` | A path contained in its vault |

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

### `src/testing/`

| Name | File | Does |
|---|---|---|
| `FakeEngineProcess` | `fake-engine-process.ts` | An engine in memory that speaks the wire |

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

## What comes next

Names may still change. A class moves up to [What exists](#what-exists) in the commit that lands it.

| Folder | Classes | Will do |
|---|---|---|
| `src/core/client/` | `MdaClient`, `MdaClientFactory` | All a consumer holds, and what builds it |
| `src/core/gateways/` | `EngineVaultGateway`, `EngineTypesGateway`, `EngineArtifactGateway` | Translate the shared contracts: vault, types, notes |
| `src/core/features/` | `VariablesFeature`, `RenderingFeature`, `IndexFeature`, later `LeetCodeFeature` | One opt-in contract each, with its adapter |
| `src/core/kinds/` | `KindCatalog` | Answer what an artifact type can do, without naming one |
| `src/core/write/` | `GuardedWrite`, `GuardedCreate` | Ask the user when the file changed on disk |
| `src/vscode/` | `CommandRegistry`, `ErrorPresenter`, `MessageCatalog`, `VaultWatcher`, `WebviewSurface`, `MessageRouter`, `ExtensionApp` | Commands, error texts, file watching, webviews, start-up |
| `src/testing/` | `FakeEngineClient`, `FakeMdaClient`, `EngineContractSuite` | Doubles for adapters and consumers; one set of checks for the fake and the real engine |
