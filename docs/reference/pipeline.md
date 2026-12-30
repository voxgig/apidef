# Reference: pipeline stages

The pipeline is driven from [`ts/src/apidef.ts`](../../ts/src/apidef.ts). It
has five gated stages; the third stage (`transformers`) is itself fourteen
ordered passes. Each stage reads and enriches the shared `ctx`.

## Stage 1 — `parse`

Source: [`ts/src/parse.ts`](../../ts/src/parse.ts).

- Load the spec text from `<base>/../def/<model.def>` as UTF-8. Each
  ill-formed byte sequence reads as one `U+FFFD` per maximal ill-formed
  subsequence (`test/utf8-decode.tsv`).
- Reject empty/comment-only source.
- Parse YAML or JSON with `parse` from `@tabnas/openapi`, under its base
  reading. The values of a repeated key merge.
- Replace each lone surrogate in a key or a string, such as an unpaired
  `\ud800` escape, with `U+FFFD`. Keys this makes equal merge as a repeated
  key does.
- Require `openapi` or `swagger` to be present, else throw `Unsupported`.
- Ensure `components` exists.
- Remove the quotes a `paths` key still carries. The YAML parser already
  reads an explicit key (`? "/a"`, `? '/a'`) without them, and merges it with
  another spelling of the same path, as YAML requires. A double-quoted key is
  decoded as a JSON string where it is one; a single-quoted key reads `''` as
  `'`. A key whose new spelling another key already has, or would also get,
  keeps its quotes (`test/normalize-path-keys.tsv`).
- Resolve every `$ref` JSON pointer with `resolve` from `@tabnas/openapi`,
  under its `apidef` preset, recording the original pointer as `x-ref`.
  Repeated refs to one component share that component's nested children —
  the inlined schema must be treated as read-only downstream.
- Rewrite a colon path parameter to brace form, `/a/:id` to `/a/{id}`, where
  the path item or one of its operations declares `id` with `in: path`,
  directly or through a `$ref`. The rewrite runs after resolution, so a
  pointer names the path as the spec spells it. A rewrite onto a key another
  path already has, or would also get, is not made
  (`test/colon-path-keys.tsv`).

A pointer resolves by these rules, pinned by `test/parse-resolve.tsv`:

- A segment names an own key of an object, or an index of an array written as
  `0` or as digits with no leading zero, below the length. `~1` reads as `/`
  and `~0` as `~`.
- A node holding a `$ref` is followed wherever the pointer meets it: at its
  end, or on the way to a key below it. The node's other keywords win over
  its target's, so the answer does not depend on which references the walk
  has already replaced.
- A pointer that names no object leaves its `$ref` in place, with `x-ref`
  beside it. That covers a missing key, an index out of range, a string, a
  list, `null`, and a chain of references that leads back to itself.

Output: `ctx.def`. With `debug` enabled, also writes `<def>.full.json`.

## Stage 2 — `guide`

Source: [`ts/src/guide/guide.ts`](../../ts/src/guide/guide.ts),
[`ts/src/guide/heuristic01.ts`](../../ts/src/guide/heuristic01.ts).

Classify `def.paths` into entities, operations, actions, and parameter
renames, recording `why_*` traces. This stage:

1. runs the heuristic and writes `<outprefix>base-guide.aontu` (the raw
   classification, overwriting the previous one), validating that every source path/method is accounted for
   (a mismatch is a `PATH MISMATCH` error);
2. reads the guide entry file `<folder>/guide/<outprefix>guide.aontu` (which
   you author — it `@`-includes the base-guide plus the guide schema) and
   resolves it with `aontu`.
3. settles the warnings the heuristic raised about what an operation reads:
   one whose operation the entry file itself gives a `transform.res` is
   logged at `info` as `warning-resolved`, and every other one is recorded
   as a warning (see [Read warnings](./guide.md#read-warnings)).

The heuristic merges entities whose names differ only in case or
underscores, such as `use_case` from a schema and `usecase` from a path,
because PHP and case-insensitive file systems cannot tell them apart. The
spelling with the most words keeps every path, unless both entities hold the
same operation on one path.

Because step 1 writes the base-guide before step 2 reads it, a cold start
works in one pass provided the guide entry file exists. Output: `ctx.guide`
(the resolved guide — see [the guide model](./guide.md)). See
[Configuration → The guide file](./configuration.md#the-guide-file).

## Stage 3 — `transformers`

Fourteen passes run in this fixed order; each is a file under
[`ts/src/transform/`](../../ts/src/transform/):

| # | pass | builds |
|---|------|--------|
| 1 | `top` | `kit.info` — title, version, `scheme` and `requirement` with the schemes the guide declares, `credential` counts over every operation, and `servers[]` with the guide's (a URL with no scheme and no leading server variable gets `https://`, and Postman's `{{name}}` becomes `{name}`) |
| 2 | `entity` | `kit.entity[name]` skeletons; the source path list (`paths$`) |
| 3 | `operation` | each entity's `op` map (`load`/`list`/`create`/`update`/`remove`/`patch`) and its `points[]`, carrying the guide's transforms in `t` |
| 4 | `graphql` | for a GraphQL definition, each point's `k: graphql` and its `gq` document, variables, and pagination |
| 5 | `contract` | each point's `co` identity, its `cr` credential, its `sv` servers where its operation or path item declares any, and `li` from the guide's `live` entry |
| 6 | `args` | each point's `g.params[]` from path parameters, or from a GraphQL field's arguments (`n`, `or`, `r`, `t`) |
| 7 | `body` | each point's `rb`, when its request body is not JSON alone, its `bf`, the properties that a JSON request body or a GraphQL input object declares, its `nb`, when its operation declares no request body and its method may carry one, and its `rs`, when a success response declares a body |
| 8 | `select` | each point's `q` — `exist[]` identifiers and `$action` markers, with an action for each point that would share another's selector |
| 9 | `field` | each entity's `fields[]` from request/response schemas, or from GraphQL types and input objects, with inferred types and per-op `req` overrides, and each point's `br`, the names in its `bf` that the request requires |
| 10 | `casecollide` | for a pair the guide stage could not merge, drops an entity without operations whose name differs only by case from one with them, since both would generate to one file, and warns when both carry operations |
| 11 | `relation` | each entity's `relations`: its links to other entities, read from its paths, query arguments, request-body fields and fields, and its area, each as the guide corrects it; `kit.area`, the areas some entity links to |
| 12 | `flow` | basic CRUD `flow` definitions per entity, and a file flow for each entity that moves files or text bodies |
| 13 | `flowstep` | the ordered `step[]` of each flow |
| 14 | `clean` | prune inactive nodes and finalize the model |

Where a stage orders names, it compares them by UTF-16 code unit, as
JavaScript's `sort()` does, so an emoji sorts before `U+E000` to `U+FFFF`
(`test/sort-order.tsv`). Reference labels are the exception, ordered by
code point.

Output: `ctx.apimodel` (see [the internal API model](./model.md)).

## Stage 4 — `builders`

Source: [`ts/src/builder/entity.ts`](../../ts/src/builder/entity.ts),
[`ts/src/builder/flow.ts`](../../ts/src/builder/flow.ts).

Render the apimodel to in-memory `jsonic` file descriptors: an **entity
builder** (entity files + an index barrel + `api-info`, and the area file
when the model has areas) and a **flow builder**. Nothing is written yet.

## Stage 5 — `generate`

Hand the descriptors to `jostraca.generate`, which writes files under
`options.folder` and overwrites what an earlier run left there
(`existing: { txt: { write: true, merge: false } }`), so a hand edit to a
generated file does not survive the next run; corrections go in the guide
entry file. Warnings collected during the run are
written to `apidef-warnings.txt`, and `result.reload` reports whether anything
changed on disk.

Then the entity, area and flow files of an earlier run that this run did not
write are removed. A file in `entity/`, `area/` or `flow/` goes when its name
carries the output prefix and ends in `.aontu` or `.aon`, and its text opens
with the head apidef writes there: `# Entity: ` for an entity; `# Areas`, a
blank line and `main: <namespace>: area: {` for the areas; and for a flow a
`# <name>` line, a blank line and `main: <namespace>: flow: <name>:`
(`test/own-model-file.tsv`). A file without that head stays. So does a name
that resolves to a file this run wrote. When a run writes
`BasicIframeInstanceFlow.aontu` where an earlier one wrote
`BasicIFrameInstanceFlow.aontu`, a case-sensitive volume holds two files and
the earlier one is removed, while a case-insensitive volume, the default on
macOS and Windows, holds one file, the one this run wrote, and it stays.

`jostraca` also keeps its own record under `<folder>/.jostraca/`: a meta log of
the run and a baseline copy of each generated file. The Go port runs this stage
through the Go module of `jostraca` with the same options, and its result
carries `Reload` and `Jres`. Both ports lay out the same files and keep the
same `.jostraca/` record. What each file contains comes from the stages before
this one, so this stage alone does not make the two ports' files identical.

## Stopping early

Set the corresponding `ctrl.step.*` flag to `false` to stop after the previous
stage — see [Configuration](./configuration.md#control-flags-ctrlstep) and
[Run only part of the pipeline](../how-to/control-the-pipeline.md).
