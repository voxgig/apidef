import { bodyRequestTransform, guideActive, guideOpName, GUIDE_OPS } from '../utility'

import { arrayBodyField } from '../guide/heuristic01'

import {
  arrayCarrier, arrayRequestSchema, guideMedia, nullableType, requestDecl, requestSchema, sameType,
} from './body'

import { routeFieldNames } from './field'

import { pointCredential, routeArgNames } from './args'


import { each } from 'jostraca'

import type { TransformResult, Transform } from '../transform'


import {
  KIT,
  GuideEntity,
  GuidePathOp,
} from '../types'

import type {
  PathDesc,
} from '../desc'

import type {
  OpName,
  ModelOpMap,
  ModelOp,
  ModelPoint,
  ModelEntity,
} from '../model'



// Emitted by the heuristic for HEAD, OPTIONS and TRACE methods; no SDK operation
// exists for them yet, so they are skipped without a warning.
const IGNORED_OPS = ['head', 'options', 'OPTIONS', 'TRACE']


const operationTransform: Transform = async function(
  ctx: any,
): Promise<TransformResult> {
  const { apimodel, def, guide } = ctx
  const kit = apimodel.main[KIT]

  let msg = 'operation '

  each(guide.entity, (gent: GuideEntity, entname: string) => {
    if (!guideActive(gent)) return

    collectOps(ctx, gent)

    const opm: ModelOpMap = {
      load: undefined,
      list: undefined,
      create: undefined,
      update: undefined,
      remove: undefined,
      patch: undefined,
    }

    const on = { gent, def, entname, guide, schemes: kit.info?.scheme }
    resolveLoad(opm, on)
    resolveList(opm, on)
    resolveCreate(opm, on)
    resolveUpdate(opm, on)
    resolveRemove(opm, on)
    resolvePatch(opm, on)
    resolveActionCreate(ctx, opm, on)

    // After patch has joined update, so each operation's routes are final.
    for (const mop of Object.values(opm)) {
      for (const mpoint of mop?.points ?? []) {
        mpoint.t.req = mpoint.t.req ?? requestDefault(on, kit.entity[entname], opm, mop!, mpoint)
        mpoint.t.res = mpoint.t.res ?? '`body`'
      }
    }

    kit.entity[entname].op = opm

    msg += gent.name + ' '
  })

  return { ok: true, msg }
}


function collectOps(ctx: any, gent: GuideEntity) {
  ; (gent as any).opm$ = (gent as any).opm$ ?? {}
  each((gent as any).paths$, (pathdesc: PathDesc) => {
    each(pathdesc.op, (gop: GuidePathOp, key: string) => {
      if (!guideActive(gop)) {
        return
      }

      const opname = guideOpName(key, gop) as OpName

      if (!GUIDE_OPS.includes(opname)) {
        if (!IGNORED_OPS.includes(opname)) {
          ctx.warn?.({
            note: `Unknown op "${opname}" on entity=${gent.name} path=${pathdesc.orig}` +
              ` is dropped: only ${GUIDE_OPS.join('/')} are resolved.` +
              ` Name the operation of another method as \`op: ${opname}: op: list\`,` +
              ` or declare a verb as \`action: ${opname}: {}\` beside a CRUD op on that path.`,
            entity: gent.name,
            path: pathdesc.orig,
            op: opname,
          })
        }
        return
      }

      ; (gent as any).opm$[opname] = (gent as any).opm$[opname] ?? { paths: [] }

      const oppathdesc: PathDesc = {
        orig: pathdesc.orig,
        segments: pathdesc.segments,
        rename: pathdesc.rename,
        method: gop.method as any,
        op: gop as any,
        action: pathdesc.action,
        def: pathdesc.def,
      }

        ; (gent as any).opm$[opname].paths.push(oppathdesc)
    })
  })

  // Of points with one selector the first keeps it, so a path's second method comes last.
  const second = (pathdesc: any) => null == pathdesc.op.op ? 0 : 1
  for (const { paths } of Object.values((gent as any).opm$) as any[]) {
    paths.sort((a: PathDesc, b: PathDesc) => second(a) - second(b))
  }
}





function resolveLoad(opm: ModelOpMap, on: OpEntity): undefined | ModelOp {
  const opdesc = opm.load = resolveOp('load', on)
  return opdesc
}


function resolveList(opm: ModelOpMap, on: OpEntity): undefined | ModelOp {
  const opdesc = opm.list = resolveOp('list', on)
  return opdesc
}


function resolveCreate(opm: ModelOpMap, on: OpEntity): undefined | ModelOp {
  const opdesc = opm.create = resolveOp('create', on)
  return opdesc
}


function resolveUpdate(opm: ModelOpMap, on: OpEntity): undefined | ModelOp {
  const opdesc = opm.update = resolveOp('update', on)
  return opdesc
}


function resolveRemove(opm: ModelOpMap, on: OpEntity): undefined | ModelOp {
  const opdesc = opm.remove = resolveOp('remove', on)
  return opdesc
}


function resolvePatch(opm: ModelOpMap, on: OpEntity): undefined | ModelOp {
  const opdesc = resolveOp('patch', on)

  if (null != opdesc && (null == opm.update || onlyActionPaths(on.gent, 'update'))) {
    if (null != opm.update) {
      opdesc.points.push(...opm.update.points)
    }
    opm.update = opdesc
    opm.update.name = 'update'
  }
  else {
    opm.patch = opdesc
  }

  return opdesc
}


// A create made only of actions on the record creates nothing: its points ride
// along into the entity's own update, as update's do when a PATCH is promoted.
function resolveActionCreate(ctx: any, opm: ModelOpMap, on: OpEntity) {
  if (null == opm.create || !onlyActionPaths(on.gent, 'create')) {
    return
  }

  const opm$ = (on.gent as any).opm$
  const paths: PathDesc[] = opm$.create.paths
  const updatePaths: PathDesc[] = [
    ...(opm$.update?.paths ?? []),
    ...(null == opm.patch ? (opm$.patch?.paths ?? []) : []),
  ]

  if (null != opm.update && updatePaths.some((p) => !hasAction(p)) &&
    paths.every(addressesRecord)) {
    opm.update.points.push(...opm.create.points)
    opm.create = undefined
    return
  }

  const verbs = [...new Set(paths.flatMap((p) => Object.keys(p.action ?? {})))].sort()
  ctx.warn?.({
    note: `Create on entity=${on.gent.name} has no route of its own, only the action ` +
      `${verbs.join(', ')}, so a create must name it with $action. Set the route's ` +
      `op in the guide if it is not a create.`,
    entity: on.gent.name,
    op: 'create',
  })
}


// A custom method's `{id}:verb` keeps its placeholder in a literal, so the
// rename is what names the record there.
function addressesRecord(p: PathDesc): boolean {
  return Object.values(p.rename?.param ?? {})
    .some((to: any) => 'id' === ('string' === typeof to ? to : to?.target)) ||
    p.segments.some((seg) => 'id' === seg.var)
}


function hasAction(p: PathDesc): boolean {
  return 0 < Object.keys(p.action ?? {}).length
}


// True when every path collected under the op carries a guide action.
function onlyActionPaths(gent: GuideEntity, opname: OpName): boolean {
  const paths: PathDesc[] = (gent as any).opm$?.[opname]?.paths ?? []
  return 0 < paths.length && paths.every(hasAction)
}


type OpEntity = { gent: GuideEntity, def: any, entname: string, guide: any, schemes?: any }


function resolveOp(opname: OpName, on: OpEntity): undefined | ModelOp {
  let mop: undefined | ModelOp = undefined
  let opdesc = (on.gent as any).opm$[opname]
  if (opdesc) {
    mop = {
      name: opname,
      points: opdesc.paths.map((p: PathDesc) => {
        const segments = p.segments

        const mpoint: ModelPoint = {
          o: p.orig,
          s: segments,
          r: p.rename,
          m: p.method,
          g: {},
          t: { ...((p as any).op?.transform ?? {}) },
          q: {
            exist: []
          }
        }

        return mpoint
      })
    }
  }
  return mop
}




// The request transform of a point whose guide sets none, read from the body
// the guide names: an object wraps the record under the entity's name or sends
// a closed body's own properties; an array is sent from a field named for its
// records, never for an argument, another route's field, or a carrier already
// named for an array of another type or requiredness.
function requestDefault(
  on: OpEntity, ment: ModelEntity, opm: ModelOpMap, mop: ModelOp, mpoint: ModelPoint,
): any {
  const media = (opname: string, q: ModelPoint) => guideMedia(on.guide, on.entname, opname, q).body
  const chosen = media(mop.name, mpoint)
  const list = arrayRequestSchema(on.def, mpoint.m, mpoint.o, chosen)
  if (null == list) {
    return bodyRequestTransform(objectSchema(on.def, mpoint, chosen), [on.gent.name]) ?? '`reqdata`'
  }
  const required = true === requestDecl(on.def, mpoint.m, mpoint.o)?.required
  const others = mop.points.filter((q) => q !== mpoint)
  const routes = Object.values(opm).flatMap((op) =>
    (op?.points ?? []).filter((q) => q !== mpoint).map((q) => ({ opname: op!.name, q })))
  const taken = [
    ...mop.points.flatMap((q) => routeArgNames(on.def, q,
      pointCredential(on.schemes, on.guide, on.def, on.entname, mop.name, q))),
    ...routes.flatMap(({ opname, q }) => routeFieldNames(ment, opname, q, on.def, media(opname, q))),
    ...others.map((q) => arrayCarrier(on.def, q, media(mop.name, q)))
      .filter((carrier) => null != carrier &&
        !(sameType(carrier.type, nullableType(list)) && carrier.required === required))
      .map((carrier) => carrier!.name),
  ]
  return '`reqdata.' + arrayBodyField(list, on.entname, taken) + '`'
}


// The object body a point sends: under the media type the guide names, else
// the preferred one, else a schema declared on the request body itself.
function objectSchema(def: any, mpoint: ModelPoint, chosen?: string): any {
  const declared = def?.paths?.[mpoint.o]?.[String(mpoint.m).toLowerCase()]?.requestBody
  return requestSchema(def, mpoint.m, mpoint.o, chosen) ??
    (null == chosen && null != declared && 'object' === typeof declared ? declared.schema : undefined)
}


export {
  operationTransform,
}
