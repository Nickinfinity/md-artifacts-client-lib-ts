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

**Status:** the skeleton and the design guards exist; the engine client arrives next. Trust the tree
over this file.

## Commands

```bash
pnpm install          # also compiles (`prepare`)
npm run compile       # tsc to dist/
npm run lint          # eslint on src/; a warning fails
npm run test:node     # core/ and testing/ suites on plain Node
npm run test:host     # vscode/ suite in the extension test host
rm -rf dist && npm test && npx tsc --noEmit   # the gate
```

`rm -rf dist` is required: `tsc` leaves the output of deleted tests behind.

## Layers

| Layer | May import | Holds |
|---|---|---|
| `src/core/` | Node only, never `vscode` | Engine client, gateways, ports, value objects |
| `src/vscode/` | `core/`, Node and `vscode` | Host adapters: commands, webviews, prompts, watchers |
| `src/testing/` | `core/`, Node and `typescript` | Design rules, fake engine, recorded replies, contract suites |

`test/testing/architecture.test.ts` checks this table and the design rules below on `src/`. Fix a
violation; never allowlist it.

- Each layer has one `index.ts`, reached through the package's `exports` map. **What it exports is
  the public API**; everything else is internal.
- Nothing here knows one extension's types, settings, command ids or texts. They are constructor
  parameters.
- **A class moves in when a second consumer needs it**, not before. The exception is the engine
  client, which belongs here from the start.

## Branching and pull requests

**Work happens on `feature/<slug>`. Pull requests always target `develop`, never `main`.** `main`
is the release branch and receives only `develop` promotions. Check the base before opening a PR.

```
feature/<slug>  ──PR──▶  develop  ──PR──▶  main
```

- One commit per wave, ticket ids leading the subject when the plan has tickets.
- Never mention AI in a commit message or PR: no trailers, footers or wording.
- Consumers install a pinned tag. Tag only after a green gate on `develop`, and never move a tag.
- A breaking change to an exported name bumps the major version (the minor while on `0.x`).
- This repo is a git submodule of `Dexsys`, at
  `Extensions_Plugins/MDArtifacts/md-artifacts-client-lib-ts`.

## Design rules — DRY, OOP, SOLID, design patterns

**This codebase is heavily object-oriented, everywhere**: all three layers, test doubles and shared
test helpers included. Every behaviour lives in a class that plays a named design pattern. The
purpose is reuse (DRY) and abstraction: callers depend on the interface wherever the class map names
one, and a second use extends or composes an existing class instead of copying it. A loose exported
function that holds behaviour is a defect, even when it is shorter.

- **DRY comes first.** One owner per behaviour. Search `src/` before adding a class; extend an
  existing owner if there is one.
- **Behaviour lives in classes** behind small role interfaces, each playing a named design
  pattern. Every class and interface doc has a line `Pattern: <name>`, with ` (<role>)` where the
  pattern has one; plain data says `Value Object` or `DTO`.
- **Constructor injection.** The consumer's Composition Root builds the objects. No Service
  Locator, no module-level mutable state.
- **Constant tables stay constants** and are passed in.
- **The plan's class map is the design** ([`CREATING_A_PLAN.md`](CREATING_A_PLAN.md) §4.1). An
  interface with one implementation is correct when the map names it as a seam.
- **KISS and `ponytail` apply only inside a class's body**, never to the design.
- **No old format, no old protocol.** No alias, fallback or compatibility path.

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

- A `.ts` file stays under ~400 lines and a function under ~50. One class per file, except a small
  family behind one interface.
- Every exported function, class and interface has a doc comment: description, `@param`,
  `@returns`, `@example`, and the `Pattern:` line for classes and interfaces.
- Comments explain why, not what.
- Relative imports end in `.js` (`Node16` resolution).
- A rule that spans files gets a test, not only a comment. Prove a new guard by watching it fail.

## Plans

- **Writing one:** follow [`CREATING_A_PLAN.md`](CREATING_A_PLAN.md).
- **Running one:** read only the plan and its companions in `docs/plans/<slug>/`. A plan is
  self-contained.
- `docs/` is gitignored and never committed.
- A plan never starts, and no refinement pass runs, until the user says so.
