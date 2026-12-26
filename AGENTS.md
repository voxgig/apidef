# AGENTS.md — agent guide for `@voxgig/apidef`

## Temporary local tool development

Prefer local symlinks to sibling tool checkouts when developing or testing
unreleased Voxgig tools together. Link to the actual package root (for example,
`apidef/ts` or `sdkgen/ts`), build that checkout, and verify that the consumer
resolves the linked code. Use existing validator local-path options where
available.

Do not create or copy `.zip`, `.tgz`, or `npm pack` snapshots into SDK projects
or ad hoc `vendor/` folders just to use local changes. Keep temporary links in
ignored dependency directories; keep machine-specific paths and temporary
`file:` dependencies out of committed manifests and lockfiles.

**Every committed dependency is a published release, in both ports.** This
is the maintainer's instruction of 10 December 2026: "for all ports,
ts,go,rs, each repo MUST use public published versions of deps". A committed
manifest names a version that the npm registry or the Go module proxy
serves, and every shared build and every CI run installs exactly that, from
the lockfile and `go.sum`, as a consumer does. No workflow checks out, builds
or links another repository in place of a dependency, and a git reference is
not a release, whatever its host. A change in another repository arrives
here by its release: when this one needs a change that is not out yet, the
other repository releases first. A run against a linked sibling is a
development aid, and says nothing about what a consumer installs. Reading
another repository's test data is not a dependency, as the Go golden
comparisons read an `apidef-validate` checkout, so long as nothing built
from that clone stands in for a package.

Archives are appropriate when testing package contents or installation from a
packed release. Put those artifacts in a temporary test directory and clean
up artifacts created by the test afterward; do not scatter them across repos.

`make deps` enforces the committed half of that rule: it passes a committed
dependency that names a published npm package or a GitHub reference, and
anything else is a finding — `file:`, `link:`, `portal:`, `workspace:`, a bare
filesystem path, a packed `.tgz`, a git reference to a host other than
github.com, an off-registry `overrides`, a lockfile resolving from a path or a
foreign registry, a Go `replace` or a Cargo `path` leaving the repository, a
committed `go.work`, a symlink escaping the repository, a committed archive, a
`.npmrc` pointing elsewhere. It judges only what git TRACKS, deliberately, so
local wiring stays legal right up to the moment it is staged. It runs under
`make test`, inside `cd ts && npm test`, and in `.githooks/pre-push` (`make
hooks` installs the hook); `make deps-test` runs the gate's own suite.
`tools/dep-gate.json` is the allowlist: every entry needs a reason, and the
gate reports an entry that has stopped matching anything, so the list cannot
outlive what it excused. The gate is looser than the rule above in one place: a
GitHub reference passes it and is no published release, so do not commit one.

Context for AI coding agents working **on** this repo or using apidef **as a
tool**. Human-readable docs are in [`docs/`](./docs/README.md); this file is
the orientation layer.

Fundamentals are recorded in [`ADR.md`](./ADR.md): decisions everything else
is built on, which must not be quietly reversed. **ADR-001 — entity names are
singular, always**, is the one most easily broken by accident, because every
source apidef infers a name from is naturally plural. **ADR-002 — `guide.aontu`
is the only correction surface**: apidef reads no `x-*` vendor extensions
(bar an operation's `x-internal`, and only while a project's guide sets
`leave: internal: true`) and no overlay documents, so a heuristic must EMIT
a rejected classification with `active: *false` rather than dropping it —
anything dropped cannot be switched back on.

## Status output from long-running work

Every transient task reports its status at least every 30 seconds, even if
the report is one line, with a percentage-complete estimate wherever one can
be computed (items done of items total, phases done of phases). That covers a
build, a test or validation run, a script, a background agent, and a wait on
CI or a release. It covers an agent's own updates to the person it works for
too: relay progress at the same cadence rather than going quiet until the
work is done. Silence longer than that cannot be told apart from a hang.

## What this tool does

apidef compiles an OpenAPI 3 / Swagger 2.0 spec into an internal **API model**
— entities, operations, fields, and flows — that downstream tooling (`sdkgen`)
turns into client SDKs. It *infers* structure OpenAPI leaves implicit: which
paths form a resource, which methods are CRUD, how params map to identifiers.

Pipeline: `parse → guide → transform×14 → builder → generate`. Entry point:
[`ts/src/apidef.ts`](./ts/src/apidef.ts).

**Building an SDK end-to-end?** apidef is the *spec → model* step of a larger
pipeline. To go from an OpenAPI spec to a tested, published SDK, start at
[`create-sdkgen/AGENTS.md`](https://github.com/voxgig/create-sdkgen/blob/main/AGENTS.md) (scaffold → generate →
test → publish); this guide covers how apidef turns your spec into the model
that drives it.

## ⚠️ The one rule that matters most

**TypeScript (`ts/`) is the canonical implementation. Go (`go/`) is a parity
port that must reproduce it exactly.** When changing behavior:

1. Change `ts/src/...` first; add/extend a test.
2. Update shared fixtures `test/*.tsv` if a pure function changed. BOTH
   languages execute every row — the TypeScript suite through
   `ts/test/tsv.test.ts`, the Go suite through `go/tsv_test.go` — which is
   what makes a fixture the shared contract rather than one language's test,
   and why it lives in the top-level `test/` rather than under either
   language. A table only one suite runs stays with that suite's tests
   (`ts/test/graphql-classify.tsv`, until Go ports `classifyGraphQLField`).
   When the guide reads a test definition differently, run `make def-routes`
   and commit the table: `test/def-routes.tsv` holds every route of every
   OpenAPI definition in `ts/test/def/`, both suites compare their guide
   against it, and a change made in one port alone fails `make all`.
3. Mirror the change into `go/...`; corresponding filenames and shared
   tests identify the matching implementation. Follow COMMENT-POLICY.md
   when a surprising difference needs a short explanation.
4. Rebuild and commit `ts/dist` + `ts/dist-test` (committed artifacts).
5. `make all` must be green.

Never make Go diverge from TS. If Go looks more correct, fix TS first.

## Commands

### Check the environment; never assume it

**This repository is worked on from MORE THAN ONE MACHINE, and from ephemeral
containers whose installed software differs from each other and from any
developer's workstation.** A toolchain, path, or version present in one is
routinely absent in the next.

So: never record an inventory of what is installed as though it were a property
of the repository, and never conclude that something cannot be built, run or
verified without checking the CURRENT environment first — `command -v <tool>`
settles it in a second. Equally, a note anywhere in this repository saying a
tool "was not available" is a fact about the environment that note was written
in, and never about yours. The list below says what the CODE needs; what you
have is yours to measure.

```sh
cd ts && npm run build      # tsc --build src test  ->  ts/dist, ts/dist-test
cd ts && npm test           # node --test dist-test/**/*.test.js   (canonical suite)
cd ts && TEST_PATTERN=foo npm run test-some   # run a subset
cd go && go test ./...                        # the Go parity suite
make all           # TS build+test AND Go build+test  (run before declaring done)
make def-routes    # rewrite test/def-routes.tsv from the TS guide after a deliberate change
```

The npm package lives in `ts/` (run `npm` there); `go/` is the parallel Go
project. `make all` from the repo root drives both.

What the code needs, and what to measure before trusting any of it:

- **Node 24+.** That is the floor CI holds the suite to (`build.yml` runs the
  matrix on 24.x and latest); `ts/package.json` declares no `engines`, so
  nothing enforces it locally. The default `node` on a given machine is
  routinely older than a 24 that is also installed — read `node --version`, and
  put the 24 you have on `PATH` rather than assuming the default is it.
- **A Go toolchain matching `go/go.mod`**, which declares `go 1.26.0`, the
  floor a module requiring this one inherits, and `toolchain go1.26.11`, the
  patch release this module builds and tests with so that `govulncheck` finds
  no reachable standard-library vulnerability; `setup-go` in `build.yml` reads
  the `toolchain` line too. An older `go` binary still builds while
  `GOTOOLCHAIN=auto` can fetch that version, and fails where the fetch cannot
  happen — so `go version` and `go env GOTOOLCHAIN` are the two things to read
  before blaming the code.
- **The Vale binary**, for the prose gate. It arrives through the
  `@vvago/vale` devDependency's install script, which `ts/.npmrc` turns off
  so that CI never downloads it: `cd ts && npm ci --ignore-scripts=false`
  installs it; `make scan-prose` exits non-zero when it is missing rather
  than skipping the Vale half. The script extracts the binary with `tar`,
  which an `overrides` entry in `ts/package.json` holds at `^8.0.2`, past
  advisories that reach every 7.x `@vvago/vale` 3.25.1 asks for; drop the
  entry once a `@vvago/vale` release depends on tar 8 itself.
- **`gh`**, for a release dispatch — see "Releasing" for what to do when it is
  absent, which is not to hand the release back.
- **An `apidef-validate` checkout**, for the Go golden comparisons in
  `go/validate_test.go`. They look in `../../apidef-validate/v1` relative to
  `go/` by default, honour `APIDEF_VALIDATE_DIR` when the checkout is somewhere
  else, and `t.Skip` when neither resolves — so a plain `go test ./...` stays
  green without it.

## Repository map

```
ts/src/        canonical source
  apidef.ts      pipeline entry (ApiDef, makeBuild, generate)
  parse.ts       parse + $ref resolution
  guide/         heuristic path→entity/op classification
  transform/     14 ordered passes: top,entity,operation,graphql,contract,args,body,
                 select,field,casecollide,relation,flow,flowstep,clean
  builder/       render model -> aontu files
  utility.ts     pure helpers (depluralize, canonize, validator, formatJSONIC, …)
  types|model|desc|def.ts   shapes & types
ts/test/       *.test.ts, solar/petstore/taxonomy specs, model-ref/ goldens, TS-only *.tsv
ts/dist*/      built JS (committed, published)
ts/bin/        voxgig-apidef CLI
ts/cmd/        standalone-executable packaging (node-sea / deno / bun)
ts/package.json  the npm package manifest (ts/ is the package root)
ts/model/      mirror of model/ (published as @voxgig/apidef/model/*)
go/            Go parity port (flat package) + *_test.go
go/model/      mirror of model/ (go:embed, package model)
model/         CANONICAL aontu model schemas: apidef.aontu, guide.aontu
test/          shared *.tsv fixtures, one table per pure function, run by BOTH suites
docs/          full documentation (tutorial / how-to / reference / explanation)
               docs/design/ and docs/review/ are working documents, not pages
STYLE-GUIDE.md how the reader-facing pages are written; tools/check_prose.py
               and .vale.ini gate them (see "Prose follows STYLE-GUIDE.md")
```

The shared aontu model (`apidef.aontu`, `guide.aontu`) is canonical at
top-level `model/` and mirrored into `ts/model/` (for npm) and `go/model/`
(for the Go module) — each packaging system can only ship files under its own
root. Edit `model/`, then `make sync-model`; `make check-model` (and the TS
suite) fail on drift.

## Using apidef as a tool

```js
const { ApiDef } = require('@voxgig/apidef')
const build = await ApiDef.makeBuild({ folder: '/proj/model', outprefix: 'petstore-' })
const result = await build(
  { name: 'petstore', def: 'petstore.yml' },   // model
  { spec: { base: '/proj/model' } },            // build
  {},
)
result.apimodel.main.kit.entity   // { pet: { op, fields, id, relations, … } }
```

- **Prerequisites:** the spec must declare `servers[0].url`, and a guide entry
  file must exist at `<folder>/guide/<outprefix>guide.aontu` (two `@`-includes:
  `@voxgig/apidef/model/guide.aontu` and `./<outprefix>base-guide.aontu`). See
  [Configuration → The guide file](./docs/reference/configuration.md#the-guide-file).
- **Spec file path rule:** the spec is read from `<build.spec.base>/../def/<model.def>`,
  **not** verbatim. Output goes to `options.folder`.
- **Stop early:** set `ctrl.step.{parse,guide,transformers,builders,generate}`
  to `false` to halt after the previous stage (e.g. `generate:false` builds the
  model in memory without writing files).
- **Override naming:** `model.main.custom.plurals = { axes: 'axe' }` fixes
  mis-singularized entity names.
- Reference: [API](./docs/reference/api.md), [Configuration](./docs/reference/configuration.md),
  [Model](./docs/reference/model.md).

## Conventions & gotchas

- **Commit `ts/dist` and `ts/dist-test`** whenever `ts/src` or `ts/test`
  changes (`cd ts && npm run build` regenerates them).
- **Validator tokens, not OpenAPI types:** field/arg `type` is `` `$STRING` ``,
  `` `$NUMBER` ``, `` `$BOOLEAN` ``, `` `$ANY` ``, … not `"string"`.
- **`$ref` inlining shares structure:** resolved refs share nested children;
  treat inlined schemas as read-only (mutating one leaks to every reference).
- **Determinism in Go:** map iteration is sorted (`sortedKeys`) to match
  JS insertion order; preserve this when porting.
- **Fixtures are LF:** `*.tsv`/`*.aontu` are forced to LF (`.gitattributes`).
- **Soft failure:** the pipeline records warnings (`apidef-warnings.txt`)
  rather than aborting; `result.ok`/`result.steps` report how far it got.
- Commit messages: clear and descriptive; do not include model/tool identifiers.

## Security: a declared scheme is not a required credential

What apidef publishes about security says a scheme is DECLARED, never that
an operation REQUIRES a credential. `main.kit.info.requirement` lists the
sets of schemes the operations' lists accept, whatever its name says, and
`main.kit.info.scheme` describes each scheme a set names (`resolveSecurity`,
`ts/src/transform/top.ts`). The set that holds the primary scheme
(`primaryScheme`), the one scheme apidef 8 described, comes first, so a
consumer that falls back to the first set sends what it sent before; the
rest keep the order they first appear in. With no set, the requirement
falls back to the primary scheme, which may be one no operation uses.
`main.kit.info.auth` is only ever written `false`, when `specDeclaresAuth`
finds nothing declared; that test is true for a scheme no operation uses,
and for a `security` list whose one entry is `{}`.

The requirement is per operation: its resolved `security`
(`ts/src/resolved.ts`: the method's own, else the guide's `require`, else
the definition's, and a guide `contract.security` replaces any of them),
where an empty list means no credential and an empty `{}` among the
alternatives means a call without one is accepted. The model records that
requirement per operation: every entity operation point carries `cr`
(`ts/src/credential.ts`). It is `required`, `optional` or `none` as the
resolved list reads, also `none` when neither the definition nor the guide
declares a scheme, and `unspecified` when a scheme is declared but no list
applies, as in a GraphQL schema whose guide gives none.
`main.kit.info.credential` counts every operation of the definition by the
same four values. `unspecified` is not `none`: it says the definition is
silent, so a consumer that reads it as either required or open is guessing
and should say so.

So never name, document or derive a fact as "requires auth" from a declared
scheme; a new fact about security says which of the two it is; and a
consumer that wants to refuse on such a fact counts first. sdkgen 4.61.0
refused on the declaration alone: 184 of the 794 public APIs the SDK fleet
is built from declare a static scheme, and in 122 of those the definition
leaves some or all operations open. See "A declared scheme is not a
required credential" in <https://github.com/voxgig/sdkgen/blob/main/AGENTS.md>.

## Prose follows STYLE-GUIDE.md

[`STYLE-GUIDE.md`](STYLE-GUIDE.md) is normative for the reader-facing pages:
the root `README.md` and every page under `docs/` except `docs/design/` and
`docs/review/`, which are working documents. Two gates enforce it and both
run in CI (`.github/workflows/docs.yml`) and under `make test`:

| Gate | Checks |
|---|---|
| `vale --minAlertLevel=error $(python3 tools/check_prose.py --files)` | Google's rules plus the banned list, at the levels in `.vale.ini` |
| `python3 tools/check_prose.py` | the banned list across line wraps, em-dash spacing and ration, first person, no emoji, no citations of a working document, resolving relative links, a complete page set |

`make scan-prose` runs both, and FAILS when the Vale binary is missing rather
than running half of itself — `cd ts && npm ci --ignore-scripts=false`
installs it. The banned list is
`.vale/styles/config/vocabularies/Apidef/reject.txt`, read by both gates.
The page set is the configuration block at the top of
`tools/check_prose.py`; a new documentation page must be reachable from it
or neither gate reads it.

Three things trip agents most often: a page must not name or link
`AGENTS.md`, `CLAUDE.md`, `ADR.md`, `TODO.md`, or anything under
`docs/design/` or `docs/review/` (state the fact instead); the em dash is
spaced (` — `) and rationed to one aside per line; and a word Vale's
dictionary does not know goes into `accept.txt` one entry at a time, never
as a suffix pattern.

## Releasing

**NOTHING IS EVER PUBLISHED FROM A WORKSTATION. The release is performed by
GitHub Actions over OIDC trusted publishing, and the way you start it is a
WORKFLOW DISPATCH.**

```bash
make publish V=8.6.0              # npm only
make publish GOV=0.7.0            # Go module only
make publish V=8.6.0 GOV=0.7.0    # both, one dispatch
```

`make publish` guards, bumps, commits, pushes `main`, waits for the remote to
actually show the pushed SHA, then dispatches `publish.yml` pinned to it. It
runs no suite: the gate is the workflow's own model check and TypeScript and
Go build and test. The same suite runs on every push in `build.yml`, and on
demand with `gh workflow run build.yml --ref main`. The workflow publishes to npm over OIDC and writes BOTH tags —
`vX.Y.Z` for npm, `go/vX.Y.Z` for the module — in a `tag` job that runs git
and nothing else. This section is the short form; the full description, with
every guard and the recovery paths, is
[docs/how-to/release-and-tag.md](./docs/how-to/release-and-tag.md), and the
Makefile and `.github/workflows/publish.yml` are the mechanism itself.

To drive the dispatch by hand — same mechanism, without the bump:

```bash
gh workflow run publish.yml --ref main \
  -f npm=true -f go=false -f expect_sha=$(git rev-parse HEAD)
```

### Never do these

| Don't | Why |
| --- | --- |
| `npm run repo-publish` / `repo-publish-quick` from a checkout | Still in `ts/package.json` and still the obvious-looking route, but they publish over a token and bypass OIDC entirely: no provenance, long-lived credential. Emergencies only. |
| `make publish-go` as the normal Go route | Its own header says "prefer the publish workflow". It commits to the CURRENT branch and tags THAT commit, so from a feature branch it publishes an immutable module version nobody reviewed — and `proxy.golang.org` caches it forever. |
| Hand the release back as "run this locally yourself" | The release is a dispatch. `gh` is absent from plenty of the environments this repository is worked on from, and that is a fact about the environment rather than about the release: check (`command -v gh`), and where it is missing prepare the commit and dispatch `publish.yml` through the GitHub API or its Actions page instead. Do not convert a CI release into a manual one. |
| Push a `v*` tag as the normal route | `publish.yml` accepts it, but that path is the FALLBACK for a tag pushed by hand and skips every guard `make publish` runs. |

`--ref main` is a moving target, and `git push` returns BEFORE the ref is
visible to every GitHub read path — so a dispatch fired immediately after a
push can resolve the commit *before* the release commit, and `expect_sha`
refuses by naming the very SHA you just pushed. `make publish` polls
`git ls-remote` until the remote agrees. If you dispatch by hand, do the same.

Keep the two ports in step: a change that touches both `ts/src` and `go/`
needs both a `vX.Y.Z` and a `go/vX.Y.Z` release, or downstreams see the fix in
one runtime only. Verify after publishing: `npm view @voxgig/apidef version`
and `GOPROXY=https://proxy.golang.org go list -m github.com/voxgig/apidef/go@vx.y.z`.

Downstream goldens: `apidef-validate` pins this package and records its
generated output, so a release that changes generated output needs a goldens
refresh there (`v1/package.json`, `v1/go/go.mod`) as a follow-up.

## Where to read more

- New to the tool? [docs/tutorial/getting-started.md](./docs/tutorial/getting-started.md)
- Changing the code? [docs/how-to/work-on-the-codebase.md](./docs/how-to/work-on-the-codebase.md)
- Why it's built this way? [docs/explanation/](./docs/explanation/architecture.md)
- Machine index: [llms.txt](./llms.txt)

## Source code comments

Follow [COMMENT-POLICY.md](COMMENT-POLICY.md): comments are sparse and terse,
only for intricate or surprising code. Names carry intent; documents carry
requirements. Run `make comments comments-test` after editing source.

Durable implementation rationale is in [COMMENT-NOTES.md](COMMENT-NOTES.md).

## Client work

Never mention or identify a private work-tracking repository, even indirectly,
in this repository or in anything the client can see. This includes code,
comments, documentation, configuration, branch names, commits, issues, pull
requests, chat messages, and visible tool calls or output.

Only plain delivery and task identifiers may be shared from internal tracking.
For example, “Delivery `rounds`, task `restart`.” Keep repository names,
URLs, paths, skill names, project and session identifiers, and transcript
references private. Describe the product work and test results normally.

## Set up the client checkout

Create a relative symlink named `CLAUDE.MD` at the repository root pointing to
`AGENTS.md` and commit the symlink. On first setup, run `ln -s AGENTS.md CLAUDE.MD`
from the root. On repeat setup, verify `readlink CLAUDE.MD` prints `AGENTS.md`.
If `CLAUDE.md` already links to `AGENTS.md`, keep it and add nothing: the two
names are the same file on a case-insensitive file system.
If a regular file already exists there, preserve its instructions in `AGENTS.md`
before replacing it. The target belongs to this client checkout.

## Track the current session

When you start a delivery, rename the active chat to its plain delivery ID if
the chat host supports renaming. Update the title when you switch deliveries.
Keep the private session key stable. If renaming is unavailable, continue
recording the worked tasks in the same session. Record the nickname of the
account that holds the chat privately when you know it, and leave it out rather
than guess.

In the deliverable description README, link to the session that worked on it.
Use the host's existing client-accessible conversation URL for a client README.
Keep private tracking links inside the private delivery report. Record the
real chat URL privately when available and link every worked task so the
report can link the session record even when the host supplies no URL.
Keep links to earlier sessions when another session takes over.

Record a timestamped session history entry of `working` when work starts or
resumes. Once the final response has been delivered and work is waiting on the
user, record `awaiting_input`. Keep `working` through progress updates. If
the host exposes delivery only after the turn ends, use its completion hook
or record the observed event on resume. Use `unknown` if activity cannot be
confirmed. Refresh the reports after a transition.

Capture each turn once in the session's private `turns.csv`. Use the capture
helper to maintain `requests.idx`, which lists only the physical CSV line
numbers of user requests. Preserve the exact message, role and turn number.

## Describe the goal

For every private node you create or update, keep both fields short and to the
point: `desc` in at most about 40 words, and `statusDetail` in a short
paragraph of at most about 80 words.

- **`desc`** states the intended outcome. For a project or delivery, name the
  capability it will provide. For a task, name the result that would finish it.
- **`statusDetail`** states where that goal stands. Say what is possible now
  and, if it affects the plan, name the remaining gap, blocker or decision.
- **`summary`**, on a delivery, is one sentence of at most 30 words on what
  the delivery makes possible and where it stands. Reports show it in place of
  longer prose, so a run-on sentence defeats it.

Create a delivery only with the user's explicit approval. Add new work,
follow-ups, rulings and redos as tasks of the delivery whose outcome they
serve, rather than opening a numbered successor for the next round.

Apply the same rule to the overall collection, sessions and messages. A
session summarizes its goal and where the work stood at handoff. A message
annotation captures the request or decision and its disposition. Preserve
the original message verbatim.

For example, a rounds delivery could have `desc` “Let players play a series
of rounds” and `statusDetail` “Players can start another round. The score still
resets between rounds.”

Keep PR and issue details, links, branch names, commit IDs, implementation
steps and test logs out of both fields. Put supporting references and
verification evidence in private history notes. When updating an older
summary that reads like a work log, condense it to the current goal and outcome.
At handoff, keep the task state and its history in sync. Update a parent
summary when the goal it describes has moved forward or its outlook has changed.

## Before and after a product pull request

1. **Before opening the product PR**, set each task whose implementation is
   ready to submit to `awaiting_merge` in its private record. In its history,
   record what was tested, the readiness time, and the branch or commit. Refresh
   the affected delivery and project summaries and reports. Open a private
   tracking PR, merge it, and confirm the update is on the tracking default
   branch. Only then submit the product PR.
2. **During review**, keep those tasks in `awaiting_merge` while the change
   is ready and waiting. If changes are requested that require more work,
   return the affected tasks to `in_progress` and record the reason. If the
   PR closes unmerged, record whether the work has resumed or returned to
   the queue.
3. **After the product PR merges**, verify the merge on the intended target
   branch. Set each task fully delivered by that merge to `done`. Append the
   actual merge time, product PR reference and merge commit to its private
   history. Refresh the summaries and reports, then open and merge a second
   private tracking PR. Confirm the completed tasks are on the tracking
   default branch.

Keep all tracking operations and references private under the sharing rules
above. The product PR describes the product change and its tests.
