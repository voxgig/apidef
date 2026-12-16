/* Copyright (c) 2024-2025 Voxgig, MIT License */


import * as Fs from 'node:fs'
import Path from 'node:path'


import {
  Jostraca, JostracaResult, Project, names
} from 'jostraca'

import { prettyPino } from '@voxgig/util'


import type {
  ApiDefOptions,
  ApiDefResult,
  Control,
  DefKind,
  Model,
  Build,
  ApiModel,
} from './types'


import {
  KIT,

  OpenModelShape,
  OpenBuildShape,
  OpenControlShape,
  ApiDefContext,
} from './types'


import {
  buildGuide,
} from './guide/guide'


import {
  parse,
} from './parse'


import {
  fixName,
} from './transform'


import {
  nom,
  loadFile,
  getdlog,
  makeWarner,
  formatJSONIC,
  depluralize,
  setCustomPlurals,
  clearCustomPlurals,
  sanitizeSlug,
  slugToPascalCase,
  writeFileSyncWarn,
  nearMissText,
  removeLegacyAon,
  relativizePath,
  pathsProblem,
  cutOffProblem,
  getModelPath,
  VALID_CANON,
  CANON_ONE,
} from './utility'


import { topTransform } from './transform/top'
import { entityTransform } from './transform/entity'
import { contractTransform } from './transform/contract'
import { operationTransform } from './transform/operation'
import { graphqlTransform } from './transform/graphql'
import { argsTransform } from './transform/args'
import { bodyTransform } from './transform/body'
import { selectTransform } from './transform/select'
import { fieldTransform } from './transform/field'
import { casecollideTransform } from './transform/casecollide'
import { relationTransform } from './transform/relation'
import { flowTransform } from './transform/flow'
import { flowstepTransform } from './transform/flowstep'
import { cleanTransform } from './transform/clean'

import {
  publishResolved, operationFacts, operationIndex, resolvedSpec,
} from './resolved'

import type { OperationFacts, OperationSelector, ResolvedSpec } from './resolved'

import { makeEntityBuilder } from './builder/entity'
import { gcAreaFiles, gcEntityFiles } from './builder/entity/entity'
import { makeFlowBuilder, flowFiles, gcFlowFiles } from './builder/flow'

// Log non-fatal wierdness.
const dlog = getdlog('apidef', __filename)


function flowNames(apimodel: any): string[] {
  return Object.values(apimodel?.main?.[KIT]?.flow ?? {}).map((flow: any) => String(flow.name))
}


// The model files the builders write besides the entity records.
function ownModelFiles(apimodel: any, outprefix: string | undefined): string[] {
  const prefix = null == outprefix ? '' : outprefix
  return [
    'api/' + prefix + 'api-info.aontu',
    'entity/' + prefix + 'entity-index.aontu',
    ...flowFiles(flowNames(apimodel), outprefix).map((file) => 'flow/' + file),
  ]
}


function warningsFileText(history: any[]): string {
  return history
    .map((n: any) => {
      const { when, ...rest } = n || {}
      return formatJSONIC(rest)
    })
    .join('\n\n')
}


function ApiDef(opts: ApiDefOptions) {

  const fs = opts.fs || Fs
  const pino = prettyPino('apidef', opts)
  const log = pino.child({ cmp: 'apidef' })
  const warn = makeWarner({ point: 'warning', log })

  // Input format: explicit option wins, else sniff from the def file name.
  // A GraphQL build defaults to the graphql01 guide strategy.
  opts.kind = opts.kind || resolveKind(opts.def)
  opts.strategy = opts.strategy ||
    ('GraphQL' === opts.kind ? 'graphql01' : 'heuristic01')

  async function generate(spec: any): Promise<ApiDefResult> {
    const start = Date.now()
    const steps: string[] = []

    let ctx: ApiDefContext | undefined = undefined
    let ctrl: Control | undefined = undefined
    let jres: JostracaResult | undefined = undefined

    try {
      ctrl = OpenControlShape(spec.ctrl || {}) as Control

      // A copy, as the build reloads its own model after a run that writes a
      // file, so what this step added to it reached the compiled model only
      // on a run that wrote nothing.
      const model: Model = OpenModelShape(modelInput(spec.model))
      const build: Build = OpenBuildShape(spec.build || {})

      // Step: parse (API spec).
      if (!ctrl.step.parse) {
        return { ok: true, steps, start, end: Date.now(), ctrl }
      }

      names(model, model.name)

      // Install per-model plural overrides for depluralize/canonize.
      // Read from model.main.custom.plurals; downstream transforms
      // and the guide pick this up implicitly via the utility module.
      setCustomPlurals((model as any)?.main?.custom?.plurals)

      const apimodel: ApiModel = {
        main: {
          [KIT]: {
            info: {},
            entity: {},
            area: {},
            flow: {},
          },
        },
      }

      const buildspec = build.spec

      let defpath = model.def

      // TOOD: defpath should be independently defined
      defpath = Path.join(buildspec.base, '..', 'def', defpath)

      log.info({
        point: 'generate-start',
        note: relativizePath(defpath),
        defpath,
        start
      })

      ctx = {
        fs,
        fsInjected: null != opts.fs,
        log,
        spec,
        opts,
        util: { fixName },
        defpath: Path.dirname(defpath),
        model,
        apimodel,
        guide: {},
        def: undefined,
        note: {},
        warn,

        metrics: {
          count: {
            path: 0,
            method: 0,
            origcmprefs: {},
            cmp: 0,
            tag: 0,
            entity: 0,
          },
          found: {
            cmp: {},
            tag: {}
          }
        },

        work: {}
      }

      const defsrc = loadFile(defpath, 'def', fs, log)

      const def = await parse(opts.kind as string, defsrc, {
        file: defpath,
        // GraphQL-only inputs; ignored by the OpenAPI parser.
        graphql: {
          endpoint: opts.endpoint,
          title: model.name,
          version: (model.main as any)?.[KIT]?.info?.version,
        },
      } as any)

      if ('OpenAPI' === opts.kind) {
        const cut = cutOffProblem(defsrc)
        if (null != cut) {
          throw new Error('@voxgig/apidef: definition ' + cut +
            ': the file looks cut off (' + relativizePath(defpath) + ')')
        }
        const problem = pathsProblem(def)
        if (null != problem) {
          throw new Error('@voxgig/apidef: definition has no paths: ' + problem +
            ' (' + relativizePath(defpath) + ')')
        }
      }

      const defkeys = Object.keys(def)

      log.info({
        point: 'root-keys',
        defpath,
        note: defkeys.join(', ')
      })

      // Only write the full JSON debug file when debug mode is enabled,
      // as JSON.stringify + sync write is expensive for large specs.
      if (opts.debug) {
        const fullsrc = JSON.stringify(def, null, 2)
        fs.writeFileSync(defpath + '.full.json', fullsrc)
      }

      ctx.def = def
      ctx.resolved = publishResolved(spec.buildctx, spec.config?.kind ?? "openapi3", def, () => ctx?.guide)

      steps.push('parse')

      // Step: guide (derive).
      if (!ctrl.step.guide) {
        return { ok: false, steps, start, end: Date.now(), ctrl, ctx }
      }

      const guideModel = await buildGuide(ctx)
      if (null == guideModel) {
        throw new Error('Unable to build guide.')
      }

      ctx.guide = guideModel.guide

      if (opts.why?.show && null != ctx.nearmiss) {
        writeFileSyncWarn(warn, fs, './apidef-near-misses.txt', nearMissText(ctx.nearmiss))
      }

      steps.push('guide')



      // Step: transformers (transform spec and guide into core structures).
      // Early stops return the model built so far: `ctrl.step.generate = false`
      // is the documented way to build the model in memory without writing
      // files (see AGENTS.md), which requires `apimodel` in the result. The Go
      // port already returns it from every early return.
      if (!ctrl.step.transformers) {
        return {
          ok: true, steps, start, end: Date.now(), ctrl,
          guide: ctx.guide, apimodel: ctx.apimodel, ctx
        }
      }

      await topTransform(ctx)
      await entityTransform(ctx)
      await operationTransform(ctx)
      // Must precede args and field: both branch on point.k === 'graphql'
      // and read the graphql block this stamps on.
      await graphqlTransform(ctx)
      await contractTransform(ctx)
      await argsTransform(ctx)
      await bodyTransform(ctx)
      await selectTransform(ctx)
      await fieldTransform(ctx)
      // Before flowTransform, so no flow is built for an entity it drops.
      await casecollideTransform(ctx)
      // After casecollideTransform, so no link names an entity it drops.
      await relationTransform(ctx)
      await flowTransform(ctx)
      await flowstepTransform(ctx)
      await cleanTransform(ctx)

      steps.push('transformers')

      // Step: builders (build generated sub models).
      if (!ctrl.step.builders) {
        return {
          ok: true, steps, start, end: Date.now(), ctrl,
          guide: ctx.guide, apimodel: ctx.apimodel, ctx
        }
      }

      const builders = [
        await makeEntityBuilder(ctx),

        await makeFlowBuilder(ctx),
      ]

      steps.push('builders')


      // Step: generate (generate model files).
      if (!ctrl.step.generate) {
        return {
          ok: true, steps, start, end: Date.now(), ctrl,
          guide: ctx.guide, apimodel: ctx.apimodel, ctx
        }
      }

      const jostraca = Jostraca({
        now: spec.now,
        fs: () => fs,
        log,
      })

      const jmodel = {}

      const root = () => Project({ folder: '.' }, async () => {
        for (let builder of builders) {
          builder()
        }
      })

      jres = await jostraca.generate({
        // folder: Path.dirname(opts.folder as string),
        folder: opts.folder,
        model: jmodel,
        existing: { txt: { write: true, merge: false } }
      }, root)

      const dlogs = dlog.log()
      if (0 < dlogs.length) {
        for (let dlogentry of dlogs) {
          log.debug({ point: 'generate-debug', dlogentry, note: String(dlogentry) })
        }
      }

      steps.push('generate')

      try {
        const kitEntity = (ctx.apimodel?.main as any)?.[KIT]?.entity || {}
        gcEntityFiles(fs, log, opts.folder as string, opts.outprefix,
          Object.keys(kitEntity))
      }
      catch (err: any) {
        log.warn({ point: 'entity-gc-failed', err, note: String(err?.message) })
      }

      try {
        gcAreaFiles(fs, log, opts.folder as string, opts.outprefix,
          (ctx.apimodel?.main as any)?.[KIT]?.area)
      }
      catch (err: any) {
        log.warn({ point: 'area-gc-failed', err, note: String(err?.message) })
      }

      try {
        gcFlowFiles(fs, log, opts.folder as string, opts.outprefix,
          flowNames(ctx.apimodel))
      }
      catch (err: any) {
        log.warn({ point: 'flow-gc-failed', err, note: String(err?.message) })
      }

      for (const file of ownModelFiles(ctx.apimodel, opts.outprefix)) {
        removeLegacyAon(fs, log, Path.join(opts.folder as string, file))
      }

      const hasWarnings = 0 < warn.history.length
      const endnote =
        hasWarnings ? `PARTIAL BUILD! There were ${warn.history.length} warnings (see above).` :
          'success'
      log[hasWarnings ? 'warn' : 'info']({ point: 'generate-end', note: endnote, break: true })

      if (hasWarnings) {
        writeFileSyncWarn(warn, fs, './apidef-warnings.txt',
          warningsFileText(warn.history))
      }

      const jfiles = jres?.files
      const reload = !!jfiles && (
        (jfiles.written?.length ?? 0) > 0 ||
        (jfiles.merged?.length ?? 0) > 0
      )

      return {
        ok: true,
        reload,
        err: null,
        start,
        end: Date.now(),
        steps,
        ctrl,
        guide: ctx.guide,
        apimodel: ctx.apimodel,
        ctx,
        jres,
      }
    }
    catch (err: any) {
      const endnote = '!! BUILD FAILED !! ' + err.message
      log.error({ point: 'generate-end', err, note: endnote, break: true })

      warn.history.push({
        point: warn.point,
        when: Date.now(),
        err,
        note: endnote
      })

      writeFileSyncWarn(warn, fs, './apidef-warnings.txt',
        warningsFileText(warn.history))

      return {
        ok: false,
        err,
        start,
        end: Date.now(),
        steps,
        ctrl,
        guide: ctx?.guide,
        apimodel: ctx?.apimodel,
        ctx,
        jres,
      }
    }
    finally {
      // Drop the per-model overrides so a subsequent generate() in
      // the same process starts with a clean utility module.
      clearCustomPlurals()
    }
  }

  return {
    generate,
  }
}


// What a generation reads of the build's model.
function modelInput(given: any): any {
  return {
    name: given?.name,
    def: given?.def,
    main: {
      [KIT]: { info: given?.main?.[KIT]?.info },
      custom: { plurals: given?.main?.custom?.plurals },
    },
  }
}


// Sniff the input format from the definition file name. GraphQL schemas use
// .graphql/.graphqls/.gql; an explicit `kind` option always wins. Introspection
// JSON must be named .graphql.json (or declared) since a bare .json could be
// either format.
function resolveKind(def?: string): DefKind {
  const name = String(def ?? '').toLowerCase()
  if (name.endsWith('.graphql') || name.endsWith('.graphqls') ||
    name.endsWith('.gql') || name.endsWith('.graphql.json')) {
    return 'GraphQL'
  }
  return 'OpenAPI'
}


ApiDef.makeBuild = async function(opts: ApiDefOptions) {
  let apidef: any = undefined

  const config = {
    def: opts.def || 'no-def',
    kind: 'openapi3',
    meta: opts.meta || {},
  }

  const build = async function(model: any, build: any, _ctx: any) {

    if (null == apidef) {
      // Resolve the input format HERE, not at makeBuild time: in the
      // documented pattern the definition filename arrives as `model.def`
      // and `opts.def` is unset, so sniffing at construction would pin every
      // build to OpenAPI and send SDL to the OpenAPI parser.
      const kind = opts.kind || resolveKind(opts.def || model.def)

      config.kind = 'GraphQL' === kind ? 'graphql' : 'openapi3'

      apidef = ApiDef({
        def: opts.def,
        fs: opts.fs,
        debug: opts.debug,
        folder: opts.folder,
        meta: opts.meta,
        outprefix: opts.outprefix,
        strategy: opts.strategy,
        kind,
        endpoint: opts.endpoint,
        auth: opts.auth,
        server: opts.server,
        pino: build.log,
        why: opts.why,
      })
    }

    const ctrl = build.spec.buildargs?.apidef?.ctrl || {}

    // `buildctx` is the model build's own context, shared across its pre and
    // post steps, and is where the resolved definition is published.
    return await apidef.generate({ model, build, config, ctrl, buildctx: _ctx })
  }

  build.step = 'pre'

  return build
}






export type {
  ApiDefOptions,
}

export type {
  PathDef,
  MethodDef,
  ServerDef,
  ServerVariableDef,
  ParameterDef,
  SchemaDef,
} from './def'

export type {
  CmpDesc,
  BasicMethodDesc,
  MethodDesc,
  MethodEntityDesc,
  EntityDesc,
  EntityPathDesc,
  PathDesc,
  OpDesc,
} from './desc'

export type {
  OpName,
  ArgKind,
  NamesCluster,
  RelationKind,
  ModelRelationLink,
  ModelEntityRelations,
  ModelArea,
  ModelOpMap,
  ModelFieldOp,
  ModelField,
  ModelArg,
  ModelPoint,
  ModelServer,
  BodyKind,
  ModelBodyField,
  ModelBody,
  ModelOp,
  ModelEntity,
  Model,
  ModelEntityFlow,
  ModelEntityFlowStep,
  ModelEntityFlowStepInput,
  ModelEntityFlowStepValidator,
  ModelEntityFlowStepSpec,
  ModelFlowFile,
} from './model'

export type {
  Credential,
  CredentialCounts,
} from './credential'


export {
  KIT,
  ApiDef,
  gcEntityFiles,
  gcAreaFiles,
  gcFlowFiles,
  warningsFileText,
  parse,
  formatJSONIC,
  depluralize,
  sanitizeSlug,
  slugToPascalCase,
  getModelPath,
  nom,
  VALID_CANON,
  CANON_ONE,

  operationFacts,
  operationIndex,
  resolvedSpec,
}

export type {
  OperationSelector,
  OperationFacts,
  ResolvedSpec,
}
