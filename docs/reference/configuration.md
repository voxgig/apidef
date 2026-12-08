# Reference: configuration & inputs

apidef's behavior is driven by three input objects passed to `generate` (or to
the `makeBuild` build function): the **model**, the **build spec**, and the
**control** flags. This page documents each, plus how the spec file is located
on disk.

## The model

The model describes *what* to build. It is validated against an open shape
(extra keys allowed). Recognized keys:

| key | type | meaning |
|-----|------|---------|
| `name` | `string` | the API/project name; also seeds generated identifiers |
| `def` | `string` | the spec **filename** (resolved as below) |
| `main.custom.plurals` | `object` | per-model plural → singular overrides for naming |
| `main.kit` / `main.def` / `main.api` | `object` | reserved model sub-trees populated by the pipeline |

Minimal model:

```js
{ name: 'petstore', def: 'petstore.yml' }
```

Model with a naming override (see
[Customize entity naming](../how-to/customize-entity-naming.md)):

```js
{
  name: 'fitness',
  def: 'fitness.yml',
  main: { custom: { plurals: { axes: 'axe', data: 'datum' } } },
}
```

## The build spec

The build spec describes *where* and *how*. apidef reads these keys from
`build.spec`:

| key | type | meaning |
|-----|------|---------|
| `base` | `string` | anchor directory for spec-file resolution (see below) |
| `buildargs.apidef.ctrl` | `object` | the control flags (when using `makeBuild`) |
| `log` | `object` | logging configuration |
| `fs` | `fs`-like | filesystem override |
| `dryrun` | `boolean` | parse/transform without writing files |

(The full shape — `path`, `use`, `res`, `require`, `watch`, … — is defined by
`OpenBuildShape` in [`ts/src/types.ts`](../../ts/src/types.ts); unrecognized
keys are passed through.)

## How the spec file is located

> The spec file path is **not** taken verbatim from `model.def`. It is resolved
> relative to the build base as:
>
> ```
> <build.spec.base>/../def/<model.def>
> ```

So with `base: '/proj/model'` and `def: 'petstore.yml'`, apidef reads
`/proj/def/petstore.yml`. Generated output, by contrast, is written to
`options.folder`. A conventional layout therefore is:

```
proj/
  def/petstore.yml     # input  (base/../def/)
  model/               # output (options.folder), also used as base
    guide/<prefix>guide.aontu   # the guide entry file (see below)
```

> A spec with no `servers` entry still builds. The `top` transform takes the
> servers the guide declares, else the base URL from the `server` option
> given to `makeBuild` (`server: 'https://api.example.com'`), and without
> either records it as the server variable `base`, which the generated SDK
> asks its caller to supply, and writes a warning. A document a framework
> generates, FastAPI for example, names no server unless the app declares
> one. The guide's `server` section is described in
> [the guide reference](./guide.md#security-schemes-and-servers-the-definition-omits).

## The guide file

The classification (guide) stage reads a guide entry file from:

```
<options.folder>/guide/<outprefix>guide.aontu
```

You author this file once. It pulls in apidef's guide schema and the
heuristic classification that apidef regenerates on every run
(`<outprefix>base-guide.aontu`):

```jsonic
# Guide entry file: put customizations below the includes. The base guide
# it includes is generated and overwritten on every build.
@"@voxgig/apidef/model/guide.aontu"
@"./<outprefix>base-guide.aontu"
```

Within a single run the base-guide is written *before* this file is read, so a
cold start works in one pass as long as the guide entry file exists. A run
whose guide sets a [leave switch](./guide.md#leaving-operations-out) unifies
it twice: the switches come from the unified guide, so the base guide is then
written again with the operations they leave out switched off, and this file
is unified over it once more. The
`@voxgig/apidef/model/guide.aontu` reference is resolved from `node_modules`,
so apidef must be installed in the project. The Go module serves the same file
from its embedded copy of the model, to the entry file only: in Go, a file the
entry includes cannot include the schema itself. The sibling include carries a `./`
because aontu reads a bare name as a package. Any classification
overrides go below the includes. apidef never rewrites this file, apart from
the migration below, while the base guide is overwritten on every run.

A project from before the `.aontu` rename still works: a
`<outprefix>guide.aon` entry file is rewritten to `.aontu`, with its includes,
on the first run, and a bare `@"<outprefix>base-guide.aontu"` include gains its
`./` the same way. The `.aon` files apidef itself wrote are removed as their
`.aontu` successors are written: the base guide, `api/<outprefix>api-info.aon`,
`entity/<outprefix>entity-index.aon`, each current flow file and
`flow/<outprefix>flow-index.aon`, and an entity record or a flow written as
`.aon` is collected with the orphaned entity and flow files. Other `.aon` files
in those folders are left alone.

## Control flags (`ctrl.step`)

The pipeline runs in five gated stages. Each flag defaults to **true**; set a
flag to `false` to stop *after the previous* stage. They must be enabled in
order — disabling an early stage short-circuits the rest.

```js
ctrl: {
  step: {
    parse: true,        // read + $ref-resolve the spec        -> result.ctx.def
    guide: true,        // classify paths into entities/ops    -> result.guide
    transformers: true, // build the in-memory apimodel        -> result.apimodel
    builders: true,     // render model -> jsonic descriptors
    generate: true,     // write the files to disk
  }
}
```

Common combinations:

| goal | flags |
|------|-------|
| full build (write files) | all `true` (the default) |
| inspect the model in memory, write nothing | `generate: false` |
| inspect classification only | `transformers: false` |
| just parse + `$ref`-resolve | `guide: false` |

When using `makeBuild`, these live at
`build.spec.buildargs.apidef.ctrl.step`. When calling `generate` directly, pass
them as `spec.ctrl`.

See [Run only part of the pipeline](../how-to/control-the-pipeline.md) for
worked examples, and [Pipeline stages](./pipeline.md) for what each stage
produces.
