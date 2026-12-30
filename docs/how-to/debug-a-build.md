# How to debug a build

apidef is built to fail *soft*: instead of aborting on a surprising spec, it
records a warning and produces as complete a model as it can. These are the levers for
seeing what happened.

## Check how far it got

`result.steps` lists the stages that ran. If it stops short of
`['parse','guide','transformers','builders','generate']`, the last entry is where
things ended.

```js
const result = await build(model, buildSpec, {})
console.log(result.ok, result.steps)
if (!result.ok) console.error(result.err)
```

A definition with no paths does not fail soft, and neither does one cut off
part way. When an OpenAPI or Swagger definition's `paths` is missing, or is
anything but an object, or a source that opens with `{` or `[` ends with a
bracket still open or inside a string, the build fails before any stage
completes: `result.ok` is `false`, `result.steps` is empty, `result.err`
names the problem and the file, and the CLI exits `1`. No model file is
written or removed, so the model of an earlier build stays in place. A
`paths` that is an empty object still builds.

## Read the warnings

Non-fatal issues are collected during the run and, if any occurred, written to
**`apidef-warnings.txt`** in the working directory. A build that produced
warnings is reported as a *partial* build in the logs. The same list is the
`warn.history` on `result.ctx`.

```js
const warnings = result.ctx?.warn?.history ?? []
```

A warning about what an operation reads, such as a list that reads its whole
body or a load that drops the arrays of records beside the key it unwraps,
is yours to settle. Declare the operation's `transform.res` in the guide
entry file, and the next build logs the warning at `info` as
`warning-resolved` instead of counting it: it leaves `warn.history`,
`apidef-warnings.txt` and the partial-build count. Declaring the read the
guide already makes is enough, since the declaration is what says you have
looked. [Read warnings](../reference/guide.md#read-warnings) lists the
warnings and the entry's shape.

## Find the routes decided narrowly

A route whose path, response or body names something other than the entity
the guide chose is a near miss. Build with `why: { show: true }` and apidef
writes them to **`apidef-near-misses.txt`** in the working directory, the
narrowest first; the same list is `result.ctx.nearmiss` on any build:

```js
const build = await ApiDef.makeBuild({ folder, why: { show: true } })
const result = await build(model, buildSpec, {})
for (const miss of result.ctx?.nearmiss ?? []) console.log(miss.margin, miss.route, miss.entity)
```

Start at the lines with a negative margin, where a rule overrode the route's
own evidence. [Near misses](../reference/guide.md#near-misses) gives the
format and what each source is.

## Turn on debug output

Pass `debug` (a level string, or `true`):

```js
const build = await ApiDef.makeBuild({ folder, debug: 'debug' })
```

With `debug` truthy, apidef also writes the fully-parsed, `$ref`-resolved spec
next to your source file as **`<def>.full.json`**. This is the single most
useful artifact when a `$ref` isn't resolving or a schema isn't what you
expect — diff it against your spec.

## See *why* a path was classified the way it was

Every classification carries a `why_*` trace. Inspect the guide directly:

```js
const result = await build(
  model,
  { spec: { ...spec, buildargs: { apidef: { ctrl: { step: { transformers: false } } } } } },
  {},
)
const planet = result.guide.entity.planet
console.dir(planet, { depth: null })   // why_path, op.*.why_op, rename, action
```

`result.guide` requires the guide entry file to be present (the guide stage
reads it). Even when that file is missing — so the guide stage errors and
`result.guide` is empty — apidef still writes the raw heuristic classification
to `<prefix>base-guide.aontu` first, so you can always open that file to read
the `why_*` traces and the entity/op assignments directly.

## Common symptoms

| symptom | likely cause | where to look |
|---------|-------------|---------------|
| `Unsupported` thrown at parse | no `openapi`/`swagger` field | the spec's top-level keys |
| `definition has no paths` error | the spec's `paths` is missing or not an object | the spec's `paths` key |
| `the file looks cut off` error | a JSON spec file that ends with a bracket still open or inside a string, such as one a dropped download left part written | the end of the spec file |
| `ENOENT … <prefix>guide.aontu` | missing guide entry file | create it — [the guide file](../reference/configuration.md#the-guide-file) |
| `no server URL in the definition` warning | spec has no `servers[0].url` | add a `servers:` entry, declare one in the guide's `server` section, pass the `server` option, or supply `base` to the SDK |
| `@voxgig/apidef: guide:` error naming a security scheme or a server | a scheme or server the guide declares that the model cannot hold, such as an unknown template token | the entry the message names, as [the guide reference](../reference/guide.md#security-schemes-and-servers-the-definition-omits) describes |
| `writes its variables in Postman's double braces` warning | a server URL names a variable as `{{name}}`, which the model carries as `{name}` | the spec's `servers`: write `{name}`, and give it a `default` under `variables` |
| `has no default for` warning | a server that an operation or its path item declares has a variable with no `default`, so the point's URL in `sv` keeps it in braces | that server's `variables`: give each a `default`; [`ModelServer`](../reference/model.md#modelserver) |
| `declares a client-credentials flow` warning | the `oauth2` scheme's client-credentials flow has no token URL, or one that is neither under the server URL nor an absolute `http` or `https` URL once each server variable takes its `default` | the flow's `tokenUrl`, and the `default` of each variable it uses; [the exchange](../reference/model.md#exchange) |
| `which its client-credentials flow does not declare` warning | a `security` list names a scope for the `oauth2` scheme that its client-credentials flow does not declare, so the token exchange does not request it | the flow's `scopes`, and the scope lists of the operations' `security`; [the exchange](../reference/model.md#exchange) |
| `which no operation accepts: no exchange is taken from it` warning | the spec has a token operation, and the scheme a client would send alone is in none of the sets the operations accept, so the exchange has no scheme to go to | the spec's top-level `security`, and the lists of its operations; [the exchange](../reference/model.md#exchange) |
| `have the same selector` warning | points of one operation take the same path parameters, required arguments and action, and their paths have no word that sets them apart, as in two spellings of one path, so only the first is ever chosen | give one of the named paths an `action`, or another entity, in the guide entry file |
| `reads its whole body` warning | a list finds no array of records to read in its body, such as a page of names, or a `POST` search that answers one object | declare what it lists as the operation's `transform.res` in the guide entry file; [Read warnings](../reference/guide.md#read-warnings) |
| `` reads `body.<key>` and drops `` warning | a list or a load reads one key of its body and drops arrays of records beside it | declare the one it should read as the operation's `transform.res`; [Read warnings](../reference/guide.md#read-warnings) |
| a `GET` you expected as a `list` is a `load` | its body is one object in which the guide finds no array of records to list, so it reads one record | switch the load off and declare the list, as [Response envelopes](../reference/guide.md#response-envelopes) shows |
| `` has no `in` `` warning | the definition declares a parameter without its location; apidef takes it as the path parameter its name spells, or else as a query argument | add the `in` to the definition upstream |
| `source not found: @voxgig/apidef/model/...` | package not resolvable from the guide file | install `@voxgig/apidef` in the project |
| `SUMMARY (1 errors): [aontu/<code>]: …` | the guide entry, or a file it includes, does not unify | the `-->` file and line in the message |
| `defines no guide map` | the guide entry file lacks its includes | [the guide file](../reference/configuration.md#the-guide-file) |
| `unresolved merge conflict` | conflict markers left in the guide entry file | the file and line named in the message |
| `PATH MISMATCH` | a path/method wasn't classified | `<prefix>base-guide.aontu`, the `why_*` traces |
| wrong entity name | irregular plural | [custom plurals](./customize-entity-naming.md) |
| `$ref` value missing | bad pointer | `<def>.full.json` |
| missing fields | schema shape not recognized | the response/request schema in `<def>.full.json` |

## Structured logs

apidef logs through `pino`. Pass your own logger via `options.pino` (or
`build.log`) to route or capture log events; otherwise a pretty logger prints
to stdout at the `debug` level you set.
