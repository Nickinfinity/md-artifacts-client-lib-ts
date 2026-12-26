# AGENTS.md

Guidance for AI agents working in this repo. **Read this file first.**

## What this repo is

`md-artifacts-client-lib-ts`: the shared TypeScript package of the MD Artifacts VS Code
extensions. It is **the client of the `mda` engine** (`mda serve`, JSON-RPC over stdio) plus the
host code every extension needs.

| Repo | Relation |
|---|---|
| `md-artifacts-cli` | The engine. Its `spec/PROTOCOL.md` is the wire authority; this repo follows it |
| `md-artifacts-snippets_and_tools-vscode` | First consumer, and the source of most code here |
| `md-artifacts-leetcode-vscode` | Second consumer |

**Style:** OOP and design patterns in everything; see [Design rules](#design-rules--dry-oop-solid-design-patterns).

**Purpose:** a library that other programs import. They depend on its contracts, not on the CLI; see
[Stable contracts](#stable-contracts--the-cli-may-change-the-client-api-may-not).

**Shape:** one agnostic client that every extension shares, plus opt-in features; see
[Shared client and features](#shared-client-and-features--agnostic-nothing-unused).

**Where things are:** [`CODE_MAP.md`](CODE_MAP.md) lists the folders, what they hold and the classes
in them. Look there before you search the tree or add a class.

**Status:** complete for protocol 2.4; [`CHANGELOG.md`](CHANGELOG.md) says what each version holds. The feature
`leetcode` comes with the cutover of its extension. Trust the tree over this file.

## Commands

```bash
pnpm install          # also compiles (`prepare`)
npm run compile       # tsc to dist/
npm run lint          # eslint on src/; a warning fails
npm run test:node     # core/ and testing/ suites on plain Node
npm run test:host     # vscode/ suite in the extension test host
rm -rf dist && npm test && npx tsc --noEmit   # the gate

# what a consumer gets from one pushed commit or tag; needs the network, opens one VS Code window
npm run compile && npm run check:consumer -- "git+https://github.com/Nickinfinity/md-artifacts-client-lib-ts.git#<commit or tag>"
```

`rm -rf dist` is required: `tsc` leaves the output of deleted tests behind. The gate
runs with `MDA_BIN` set to the pinned engine; see [Tests](#tests--tdd-mocks-and-the-real-cli).

## Layers

| Layer | May import | Holds |
|---|---|---|
| `src/core/` | Node only, never `vscode` | Engine client, gateways, ports, value objects |
| `src/vscode/` | `core/`, Node and `vscode` | Host adapters: commands, webviews, prompts, watchers |
| `src/testing/` | `core/`, Node and `typescript` | Design rules, fake engine, recorded replies, contract suites |

`test/testing/architecture.test.ts` checks this table and the design rules below on `src/`. Fix a
violation; never allowlist it.

- Each layer and each feature has one `index.ts`, reached through the package's `exports` map. **What
  it exports is the public API**; everything else is internal.
- Nothing here knows one extension's types, settings, command ids or texts. They are constructor
  parameters.
- **A class moves in when a second consumer needs it**, not before. The exception is the engine
  client with its adapters, which belong here from the start: they are the one door to the CLI.

## Shared client and features — agnostic, nothing unused

An extension gets what both extensions share, and asks for the rest by name. It never loads code that
only the other one uses.

```
                 ┌─ shared: vault · types · artifacts · naming · kinds   (every consumer)
consumer ──▶ MdaClient
                 └─ use(new VariablesFeature()) ──▶ VariablesGateway     (only who imports it)
```

| Part | Entry point | Snippets | LeetCode |
|---|---|---|---|
| shared client, `src/core/language/`, `src/core/write/` | `./core` | yes | yes |
| host code | `./vscode` | yes | yes |
| `Html` without `vscode` | `./html` | no | yes |
| features `variables`, `rendering`, `indexes` | `./features/<name>` | yes | no |
| feature `leetcode` | `./features/leetcode` | no | yes |
| error texts of one feature | `./vscode/messages/<name>` | its own | its own |

- **Shared or feature?** A contract is shared when both extensions call it. Otherwise it is a
  feature in `src/core/features/<name>/`: contract, adapter and `Feature` class (Abstract Factory).
- **Nothing shared imports a feature, and no feature imports another.** `./core` loads no file of one.
- **No artifact type by name in `src/`**: no `'Snippet'`, no `'Templates'`. What differs between types
  is a fact asked from `KindCatalog`, or a constructor value. Fields that only some types have go in
  the `properties` map of a note.
- **A feature reaches the engine through `RequestPort`**, which `MdaClient.use` hands it. The port
  names no op and no wire type.
- A new feature is new files plus its message table and `l10n` files. If it needs an edit in a shared
  class, the design is wrong.

## Stable contracts — the CLI may change, the client API may not

This is a library, so its first duty is a clear contract that outlives any engine version.

```
consumer ──▶ contracts (interfaces, domain types) ◀── adapters ──▶ EngineClient (proxy) ──▶ mda
             src/core/contracts/                      src/core/gateways/    src/core/engine/
```

| Folder | Side | Pattern | Rule |
|---|---|---|---|
| `src/core/contracts/` | public | interfaces, `Value Object`, `DTO` | Domain words only. Imports nothing from `engine/` or `gateways/` |
| `src/core/vault/`, `language/`, `kinds/`, `write/` | public | `Value Object`, Registry, Template Method | Domain classes over the contracts. Never the wire |
| `src/core/shape/` | internal | Specification | Shape checks on untrusted values. Imports nothing |
| `src/core/gateways/` | internal | **Adapter** | One per shared contract. With the adapters of `features/`, the only place that knows both the contract and the wire |
| `src/core/features/<name>/` | public by its own entry point | **Abstract Factory**, **Adapter** | One opt-in contract; its adapter stays internal |
| `src/core/engine/` | internal | **Proxy**, State, Decorator, Chain of Responsibility | Process, session, op names and wire types. Never exported by `core/index.ts` |
| `src/core/client/` | public | **Facade**, **Abstract Factory** | `MdaClient` is all a consumer holds; its factory builds the rest |

- **A CLI change ends in an adapter.** If it would change a contract, first look for a mapping. If
  there is none, the contract change is a decision with a row in the plan and a major version.
- **Contracts grow, they do not change**: a new member or type is fine, a renamed, removed or
  retyped one is breaking.
- **Every contract states its promise** in its doc comment: what goes in, what comes out, which
  error codes, and what never happens (for example "never throws").
- **Every contract has a contract suite** in `testing/`, run against the real engine.
- **Other patterns serve the same end**: Strategy for a port the consumer fills in, Decorator for
  tracing, Template Method for a shared flow, Observer for events, Registry for lookups.
- One engine major per release: adapters are replaced, never kept side by side.

The layer table of `architecture.test.ts` enforces the folder rules as each folder lands.

## Tests — TDD, mocks and the real CLI

The failing test comes first and fails for the right reason. An adapter has three kinds of test:

| Kind | Runs against | Proves |
|---|---|---|
| Mock | `FakeEngineClient` | The params sent; a reply of the wrong shape gives `client.protocol` |
| Recorded | the op cases in `test/fixtures/engine/` | Real replies map, and error codes pass through |
| Session | the pinned `mda` binary on a temporary vault | Notes can really be created, read, listed, updated and deleted |

- The contract suite runs a session for **every** type the engine lists, and names none of them.
- A session runs when `MDA_BIN` holds the path of the binary. A missing one skips with a loud line, and
  a skip makes the gate of a wave red. A set but wrong path fails.
- A session points `MDA_CONFIG_DIR`, `HOME` and the XDG variables into its temporary folder: the engine
  keeps its own configuration outside the vault.

## Branching and pull requests

**Work happens on `feature/<slug>`. Pull requests always target `develop`, never `main`.** `main`
is the release branch and receives only `develop` promotions. Check the base before opening a PR.

```
feature/<slug>  ──PR──▶  develop  ──PR──▶  main
```

- One commit per wave, ticket ids leading the subject when the plan has tickets.
- Never mention AI in a commit message or PR: no trailers, footers or wording.
- Consumers install a pinned tag. Tag only after a green gate on `develop`, and never move a tag: a wrong one gets
  a new patch version.
- **A release**, in this order: the version in `package.json` with its section in `CHANGELOG.md` → gate → push →
  `check:consumer` on the commit → PR to `develop`, merged with a merge commit → gate on `develop` → annotated tag
  `vMAJOR.MINOR.PATCH`, on the user's word → `check:consumer` on the tag → PR from `develop` to `main`.
- A breaking change to an exported name bumps the major version (the minor while on `0.x`).
- This repo is a git submodule of `Dexsys`, at
  `Extensions_Plugins/MDArtifacts/md-artifacts-client-lib-ts`.

## Design rules — DRY, OOP, SOLID, design patterns

**This codebase is heavily object-oriented, everywhere**: all three layers, test doubles and shared
test helpers included. Every behaviour lives in a class that plays a named design pattern. The
purpose is reuse (DRY) and abstraction: callers depend on the interface wherever the class map names
one, and a second use extends or composes an existing class instead of copying it. A loose exported
function that holds behaviour is a defect, even when it is shorter.

- **DRY comes first.** One owner per behaviour. Read [`CODE_MAP.md`](CODE_MAP.md) and search `src/`
  before adding a class; extend an existing owner if there is one. A commit that adds, moves or
  removes a class updates the map; `code-map.test.ts` checks it.
- **Behaviour lives in classes** behind small role interfaces, each playing a named design
  pattern. Every class and interface doc has a line `Pattern: <name>`, with ` (<role>)` where the
  pattern has one; plain data says `Value Object` or `DTO`.
- **Constructor injection.** The consumer's Composition Root builds the objects. No Service
  Locator, no module-level mutable state.
- **Constant tables stay constants** and are passed in.
- **The plan's class map is the design** ([`CREATING_A_PLAN.md`](CREATING_A_PLAN.md) §4.1). An
  interface with one implementation is correct when the map names it as a seam.
- **KISS and `ponytail` apply only inside a class's body**, never to the design.
- **No rule of the engine is written again here.** A check guards a shape, a path before its I/O, or our
  own session; what is right or wrong in a vault, the engine says.
- **No old format, no old protocol.** No alias, fallback or compatibility path. Stability comes from
  the contracts, not from speaking two protocols.

## Security rules

A check lives **inside** the class that does the dangerous thing, never in a removable decorator.

- Engine output, vault content, settings and webview messages are untrusted: guard the shape and
  reject, never sanitise.
- The engine is spawned from an absolute path with an argv array, never through a shell.
- Paths are contained right before the I/O they protect.
- HTML text and attributes go through the HTML escape; script strings through the script escape;
  text a script turns into HTML goes through both, HTML first.
- Every write carries the hash of the last read. A conflict is asked about, never re-sent.

## Code style

The same rules as the Snippets extension, adapted to a library.

### File size and complexity

- A `.ts` file stays under **~400 lines**. Plan a split at ~500; past 700, split before adding.
- A function stays under **~50 lines**, with a cognitive complexity of at most 15 (`S3776`).
- A class owns **one concern**. If it needs a `// ── Section X ──` banner to navigate, that section
  is a class of its own.
- **One class per file**, named after its responsibility, except a small family behind one
  interface. A feature gets a folder, not a file.
- What several classes need is a class of its own, injected into them; never a module-level
  singleton in a `shared.ts`.
- Reaching for a file that is already large? A different concern goes to a new class in a sibling
  file. If a file crosses 400 lines while you finish a feature, propose the split in that PR.

### Doc comments (JSDoc)

- **Every function, method, class and interface has a JSDoc block**, exported or not, `private` too.
  It holds a concise description, a `@param` tag per parameter, a `@returns` tag unless it returns
  nothing, and at least one `@example`. A constructor needs no `@returns`.
- **Every class and interface doc also has a `Pattern: <name>` line**, with ` (<role>)` where the
  pattern has one; plain data says `Value Object` or `DTO`. `PatternDocRule` checks it.
- A method that implements a documented interface method may say `@inheritdoc` instead.
- A public contract also states its promise: the error codes, as `@throws`, and what never happens.

```ts
/**
 * Answers how long to wait before the next start, or that there is none.
 *
 * Pattern: Strategy
 *
 * @example
 * const retry = new RetryPolicy(clock);
 */
export class RetryPolicy {
	/**
	 * Reads the wait from the failures still inside the window. Changes nothing.
	 *
	 * @returns The wait in milliseconds, or `'stop'`.
	 * @example
	 * retry.next(); // 1000
	 */
	next(): number | 'stop' { … }
}
```

### Comments

- Comments explain **why**, not **what**: well-named identifiers already say what the code does.
- Inside a longer function, inline section comments (`// ── Section name ───`) group the logical
  blocks.
- A deliberate simplification carries a `ponytail:` comment with its ceiling and the upgrade path.

### Invariants

- **An invariant stated only in a comment is not an invariant.** One that spans files gets a test,
  and the comment names it.
- **A list that enumerates a domain set is derived, or guarded against drift.** A hand copy with a
  missing entry gives wrong behaviour and no error.
- **A guard that cannot fail is decoration.** Prove each new one: plant the exact bug, watch it go
  red, restore.
- **"Duplicate" is a claim about behaviour, not shape.** Compare the bodies before you merge two.
- **Client JS of a webview cannot import**: it gets one shared exported snippet, never a copy.

### File organisation

- Folders follow the [layers](#layers) and the [contract sides](#stable-contracts--the-cli-may-change-the-client-api-may-not).
  Vault rules are the engine's: re-implementing one in TypeScript is a defect.
- No `vscode` type outside `src/vscode/`: adapt at the edge.
- Relative imports end in `.js` (`Node16` resolution).

### Lint gotchas

ESLint checks import naming, `curly`, `eqeqeq`, `semi` and `no-throw-literal`; any warning fails.
SonarLint in the IDE reports the `S` rules, and those are fixed, not filed:

- `RegExp.exec(str)`, not `str.match(re)` (`S6594`).
- `str.startsWith(x)`, not `/^x/.test(str)` (`S6557`).
- No nested template literals: name the inner expression first (`S4624`).
- Cognitive complexity of at most 15 per function (`S3776`): extract a method when you get close.

## Plans

- **Writing one:** follow [`CREATING_A_PLAN.md`](CREATING_A_PLAN.md).
- **Running one:** read only the plan and its companions in `docs/plans/<slug>/`. A plan is
  self-contained.
- `docs/` is gitignored and never committed.
- A plan never starts, and no refinement pass runs, until the user says so.
