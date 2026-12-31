/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import {
  activeActions, bodyRequestTransform, fieldName, guideActive, guideOpName, guideParts, isParam,
  opsNamed, paramName, paramOf, propIsList, renameTarget, routeParams, sortedKeys,
} from '../utility'

import { arrayBodyField } from '../guide/heuristic01'

import { paramSchema } from './args'

import {
  arrayCarrier, arrayRequestSchema, binarySchema, requestBody, requestFieldSchema, requestSchema,
} from './body'

import { composedFields } from './field'

import { flat, heldObjects, wordsOf } from './link'

import { KIT } from '../types'

import type { Held } from './link'
import type { ModelEntity, ModelPoint, ModelSession, ModelSessionOp } from '../model'
import type { GuideSession, GuideSessionOp } from '../types'


const DIALECT = 'parts'

const SESSION_OPS = ['part', 'complete', 'abort', 'held'] as const

type SessionOpKey = typeof SESSION_OPS[number]

const COMPUTED = ['number', 'range', 'offset', 'size', 'md5', 'sha1', 'sha256', 'sha512']
const COMPUTED_RE = /\{(?:number|range|offset|size|(?:md5|sha1|sha256|sha512)(?::hex)?)\}/g

const OPENING_WORDS = ['create', 'start', 'init', 'initiate', 'begin', 'open']

// Literals that a part's own variable follows.
const PART_LITERALS = ['parts', 'part', 'chunks', 'chunk', 'blocks', 'block', 'segments', 'segment']

// Headers that HTTP itself, or the credential, gives a value.
const OWN_HEADERS = ['accept', 'contenttype', 'authorization']


// One operation of the guide on one of its paths.
type Route = {
  entity: string
  path: string
  method: string
  op: string
  action?: string
  gpath: any
  gop: any
  req?: any
}

type Arg = {
  name: string
  as: string
  at: 'path' | 'query' | 'header' | 'cookie' | 'body'
  required: boolean
  bytes: boolean
  schema: any
  param?: any
}

// What a session's operations can take a value from: the path of its record,
// what opening and loading it answer, and what the caller gave to open it.
type Around = { item: string[], records: Held[], opens: Set<string> }


function textOf(value: any): string | undefined {
  return 'string' === typeof value && '' !== value ? value : undefined
}


function partsSession(gent: any): GuideSession | undefined {
  const session = gent?.session
  return DIALECT === session?.dialect && guideActive(session) && guideActive(gent) ? session : undefined
}


function sessionOp(session: GuideSession, key: SessionOpKey): any {
  const sop = session[key]
  return null != sop && 'object' === typeof sop && guideActive(sop) ? sop : undefined
}


// The values one operation is given, each under the words that name it.
function sessionValues(sop: any): [string, string][] {
  const listed = [['', sop.fields], ['item ', sop.item]] as [string, any][]
  return listed.flatMap(([at, held]): [string, any][] => null != held && 'object' === typeof held ?
    sortedKeys(held).map((name) => [at + '`' + name + '`', held[name]]) : [[at.trim(), held]])
    .filter((one): one is [string, string] => null != textOf(one[1]))
}


// What is wrong with each session in parts that is on, as the guide leaves it.
function partsErrors(guide: any): string[] {
  const errs: string[] = []
  for (const ename of sortedKeys(guide?.entity ?? {})) {
    const session = partsSession(guide.entity[ename])
    if (null == session) {
      continue
    }
    const where = `session of ${ename}: `
    if (null == sessionOp(session, 'part')) {
      errs.push(where + 'no part, so nothing says which operation takes a part of the file')
    }
    for (const key of SESSION_OPS) {
      const sop = sessionOp(session, key)
      if (null == sop) {
        continue
      }
      if (null == textOf(sop.op)) {
        errs.push(where + key + ' has no op, so nothing says which operation it is')
      }
      for (const [name, value] of sessionValues(sop)) {
        if (/[{}]/.test(value.replace(COMPUTED_RE, ''))) {
          errs.push(where + `${key} gives ${name} the value \`${value}\`, and what stands in braces` +
            ` is one of ${COMPUTED.join(', ')}`)
        }
      }
      if (null != itemOf(sop.item) && null == textOf(sop.list)) {
        errs.push(where + key + ' has an item and no list, so nothing says which field lists the parts')
      }
      if ('number' === typeof sop.first && !(Number.isSafeInteger(sop.first) && 0 <= sop.first)) {
        errs.push(where + `${key} has first ${sop.first}, which is neither 0 nor a positive whole number`)
      }
    }
  }
  return errs
}


// One whose keys are all refused is no item.
function itemOf(item: any): string | Record<string, string> | undefined {
  if (null == item || 'object' !== typeof item) {
    return textOf(item)
  }
  const kept = sortedKeys(item).filter((name) => null != textOf(item[name]))
  return 0 === kept.length ? undefined : Object.fromEntries(kept.map((name) => [name, item[name]]))
}


// A path as its segments, a custom method after a variable on its own.
function segmentsOf(path: string): string[] {
  return guideParts(path).flatMap((part) => part.match(/^(\{[^}]+\})(:.+)$/)?.slice(1) ?? [part])
}


function sameSegment(a: string, b: string): boolean {
  return a === b || (isParam(a) && isParam(b))
}


function beneath(path: string[], item: string[]): boolean {
  return item.length <= path.length && item.every((segment, i) => sameSegment(segment, path[i]))
}


function samePath(a: string[], b: string[]): boolean {
  return a.length === b.length && beneath(a, b)
}


// Where an entity's records are: a plain path that ends in the record's key,
// or the path of an action, cut after it.
function itemPaths(gent: any): string[][] {
  const out: string[][] = []
  for (const path of sortedKeys(gent?.path ?? {}).filter((one) => guideActive(gent.path[one]))) {
    const segments = segmentsOf(path)
    const vars = segments.map((segment, i) => isParam(segment) ? i : -1).filter((i) => 0 <= i)
    const key = vars.find((i) => 'id' === paramName(paramOf(segments[i]), gent.path[path].rename?.param)) ??
      vars[vars.length - 1]
    const plain = 0 === Object.keys(activeActions(gent.path[path].action)).length
    if (null == key || (plain && key !== segments.length - 1) ||
      (vars[0] < key && PART_LITERALS.includes(flat(segments[key - 1])))) {
      continue
    }
    const item = segments.slice(0, key + 1)
    if (!out.some((other) => samePath(other, item))) {
      out.push(item)
    }
  }
  return out
}


function deepest(items: string[][], path: string[]): string[] | undefined {
  return items.filter((item) => beneath(path, item)).sort((a, b) => b.length - a.length)[0]
}


function routesOf(gent: any, entity: string): Route[] {
  const paths = gent?.path ?? {}
  return sortedKeys(paths).filter((path) => guideActive(paths[path])).flatMap((path) => {
    const gpath = paths[path]
    const action = Object.keys(activeActions(gpath?.action)).sort()[0]
    return sortedKeys(gpath?.op ?? {}).filter((key) => guideActive(gpath.op[key])).map((key) => ({
      entity, path, method: String(gpath.op[key]?.method ?? '').toUpperCase(),
      op: guideOpName(key, gpath.op[key]), ...(null == action ? {} : { action }),
      gpath, gop: gpath.op[key],
    }))
  })
}


function pathArgs(route: Route, params: any[]): Arg[] {
  const names = [...route.path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1])
  return names.map((name) => {
    const param = params.find((one) => 'path' === one.in && name === one.name)
    return {
      name, as: paramName(name, route.gpath?.rename?.param), at: 'path', required: true, bytes: false,
      schema: paramSchema(param), param,
    }
  })
}


// The body fields a caller names. The request transform decides which object
// has them, and which field an array body is sent from.
function bodyArgs(def: any, route: Route): Arg[] {
  const { method, path } = route
  const media = textOf(route.gop?.body?.media)
  const body = requestBody(def, method, path, media)
  if ('raw' === body?.kind) {
    return []
  }
  const json = null == body || 'json' === body.kind
  const list = arrayRequestSchema(def, method, path, media)
  const req = route.req ?? route.gop?.transform?.req ?? (null != list ?
    '`reqdata.' + arrayBodyField(list, route.entity) + '`' :
    bodyRequestTransform(requestSchema(def, method, path, media), [route.entity]))
  const mpoint = { m: method, o: path, t: { req } } as ModelPoint
  const carrier = arrayCarrier(def, mpoint, media)
  const args: Arg[] = composedFields(requestFieldSchema(def, mpoint, media))
    .filter((field) => true !== field.readOnly)
    .map((field) => ({
      name: field.key$, as: json ? fieldName(field.key$) : field.key$, at: 'body',
      required: true === field.required,
      bytes: !json && binarySchema(true === propIsList(field) ? field.items : field), schema: field,
    }))
  return null == carrier ? args : [...args, {
    name: carrier.name, as: carrier.name, at: 'body', required: carrier.required, bytes: false, schema: list,
  }]
}


function routeArgs(def: any, route: Route): Arg[] {
  const pathdef = def?.paths?.[route.path]
  const params = routeParams(pathdef, pathdef?.[route.method.toLowerCase()])
    .filter((param) => 'string' === typeof param?.name)
  const named: Arg[] = params.filter((param) => ['query', 'header', 'cookie'].includes(param.in))
    .map((param) => ({
      name: param.name, as: renameTarget(param.name, route.gpath?.rename?.[param.in]) ?? param.name,
      at: param.in, required: true === param.required, bytes: false, schema: paramSchema(param), param,
    }))
  return [...pathArgs(route, params), ...named, ...bodyArgs(def, route)]
}


// A request that is bytes, or says which of a file's bytes it holds.
function takesBytes(def: any, route: Route): boolean {
  const body = requestBody(def, route.method, route.path, textOf(route.gop?.body?.media))
  return true === body?.binary || (body?.fields ?? []).some((field) => true === field.binary) ||
    routeArgs(def, route).some((arg) => 'header' === arg.at && 'contentrange' === flat(arg.name))
}


function propNamed(props: Record<string, any>, name: string): string | undefined {
  return sortedKeys(props).find((key) => flat(name) === flat(key) && !key.includes('.'))
}


// The object of an answer that is the session's record: the whole of it where
// that has the session's key, else the one it holds that does.
function answeredRecord(def: any, route: Route | undefined, keys: string[]): Held[] {
  const held = null == route ? [] :
    heldObjects(def, route.method, route.path, route.gop?.transform?.res)
  const having = (among: Held[], names: string[]) =>
    among.find((one) => names.some((name) => null != propNamed(one.props, name)))
  const record = having(held.slice(0, 1), [...keys, 'id']) ?? having(held, keys) ??
    having(held, ['id']) ?? held[0]
  return null == record ? [] : [record]
}


function requiredArgs(def: any, route: Route): Arg[] {
  return routeArgs(def, route).filter((arg) => arg.required)
}


// What surrounds the session whose operations are on these routes, the ones
// that say best where it is first.
function around(def: any, gent: any, ename: string, taken: Route[]): Around {
  const items = itemPaths(gent)
  const item = taken.map((route) => deepest(items, segmentsOf(route.path)))
    .find((found) => null != found) ?? []
  const above = (route: Route) => 1 < item.length && samePath(segmentsOf(route.path), item.slice(0, -1))
  const routes = routesOf(gent, ename)
  const creates = routes.filter((route) => 'create' === route.op && !takesBytes(def, route) &&
    !taken.some((one) => null != one.action && route.path === one.path && route.method === one.method))
  const plain = creates.filter((route) => null == route.action &&
    !items.some((one) => samePath(one, segmentsOf(route.path))))
  const opening = plain.find(above) ?? plain[0] ??
    creates.find((route) => OPENING_WORDS.includes(wordsOf(route.action ?? '')[0])) ?? creates.find(above)
  const loads = routes.filter((route) => 'load' === route.op && null == route.action)
  const load = loads.find((route) => samePath(segmentsOf(route.path), item)) ?? loads[0]
  const keys = 0 < item.length ? [paramOf(item[item.length - 1])] :
    taken.flatMap((route) => requiredArgs(def, route).map((arg) => arg.name))
  return {
    item,
    records: [opening, load].flatMap((route) => answeredRecord(def, route, keys)),
    opens: new Set((null == opening ? [] : requiredArgs(def, opening)).map((arg) => flat(arg.name))),
  }
}


// The path of the first of these properties in what opening the session answers,
// then in what loading it does.
function recordPath(places: Around, ...names: string[]): string | undefined {
  return places.records.flatMap(({ at, props }) => names.map((name) => propNamed(props, name))
    .filter((key) => null != key).map((key) => at + key))[0]
}


// Whether a path argument is the session's key, or one of the others that lead to it.
function placeOf(arg: Arg, route: Route, places: Around): 'key' | 'shared' | undefined {
  if ('path' !== arg.at) {
    return undefined
  }
  const path = segmentsOf(route.path)
  const vars = places.item.map((segment, i) => isParam(segment) ? i : -1).filter((i) => 0 <= i)
  const at = vars.find((i) => beneath(path, places.item) ? arg.name === paramOf(path[i]) :
    flat(arg.name) === flat(paramOf(places.item[i])))
  return null == at ? undefined : at === vars[vars.length - 1] ? 'key' : 'shared'
}


// The path of the session's key for an operation of its own entity. The entity
// knows a key that its record has under the argument's name in the model.
function ownKeyPath(arg: Arg, places: Around): string | undefined {
  for (const { at, props } of places.records) {
    if ('' === at && null != props[arg.as]) {
      return undefined
    }
    const key = propNamed(props, arg.name) ?? propNamed(props, arg.as)
    if (null != key) {
      return at + key
    }
  }
  return undefined
}


// An argument that no value of the session's is for.
function needless(arg: Arg, route: Route, places: Around, own: boolean): boolean {
  const place = placeOf(arg, route, places)
  return arg.bytes || 'shared' === place || ('key' === place && own && null == ownKeyPath(arg, places)) ||
    ('key' !== place && places.opens.has(flat(arg.name))) ||
    ('header' === arg.at && OWN_HEADERS.includes(flat(arg.name)))
}


function pointArgs(mpoint: ModelPoint): any[] {
  return (['params', 'query', 'header', 'cookie'] as const).flatMap((kind) => mpoint.g?.[kind] ?? [])
}


function pointFields(mpoint: ModelPoint): string[] {
  return [...(Array.isArray(mpoint.bf) ? mpoint.bf : []), ...(mpoint.rb?.fields ?? []).map((field) => field.name)]
}


// The model's name for a body field, by the definition's spelling or by its own.
function modelField(points: ModelPoint[], name: string): string | undefined {
  const fields = points.flatMap(pointFields)
  return fields.find((field) => name === field) ?? fields.find((field) => fieldName(name) === field)
}


// The same for an argument, or else a body field, and whether the definition
// spells it so.
function modelName(points: ModelPoint[], name: string): { name: string, wire: boolean } | undefined {
  const args = points.flatMap(pointArgs)
  const spelled = (marg: any) => String(marg.or ?? marg.n)
  const exact = args.find((marg) => name === spelled(marg))
  const arg = exact ?? args.find((marg) =>
    'header' === marg.k && name.toLowerCase() === spelled(marg).toLowerCase()) ??
    args.find((marg) => name === marg.n)
  const found = arg?.n ?? modelField(points, name)
  return null == found ? undefined : { name: found, wire: null == arg ? name !== found : arg === exact }
}


// Each value under the model's name for its argument, and the names that match
// none. The heuristic spells a name as the definition does, so of two for one
// argument the other is the author's.
function modelFields(points: ModelPoint[], fields: any): { fields: Record<string, string>, unknown: string[] } {
  const named = sortedKeys(fields ?? {}).map((key) => ({ key, value: fields[key], found: modelName(points, key) }))
    .sort((a, b) => Number(true === b.found?.wire) - Number(true === a.found?.wire))
  const given = new Map(named.map(({ key, value, found }) => [found?.name ?? key, value]))
  return {
    fields: Object.fromEntries([...given].filter(([, value]) => 'string' === typeof value)),
    unknown: named.filter(({ value, found }) => null == found && 'string' === typeof value).map(({ key }) => key),
  }
}


// The points of a guide operation, and the operation that has them in the
// model: update takes in a patch that is alone, and a create of actions only.
function modelPoints(
  guide: any, entities: any, ename: string, op: string, action?: string,
): { op: string, points: ModelPoint[] } {
  const taking = (opname: string): ModelPoint[] => (entities[ename]?.op?.[opname]?.points ?? [])
    .filter((mpoint: ModelPoint) => action === mpoint.q?.$action)
  const own = taking(op)
  const moved = 0 < own.length || !['create', 'patch'].includes(op) ? [] :
    taking('update').filter((mpoint) => opsNamed(guide?.entity?.[ename]?.path?.[mpoint.o], op).some((gop) =>
      String(gop?.method).toUpperCase() === String(mpoint.m).toUpperCase()))
  return 0 < moved.length ? { op: 'update', points: moved } : { op, points: own }
}


function pointRoute(guide: any, ename: string, mpoint: ModelPoint): Route {
  const gpath = guide?.entity?.[ename]?.path?.[mpoint.o]
  const method = String(mpoint.m).toUpperCase()
  const gop = sortedKeys(gpath?.op ?? {}).map((key) => gpath.op[key]).find((one: any) =>
    guideActive(one) && method === String(one?.method).toUpperCase())
  return {
    entity: ename, path: mpoint.o, method, op: '', gpath, gop, req: mpoint.t?.req,
    ...(null == mpoint.q?.$action ? {} : { action: mpoint.q.$action }),
  }
}


type Resolved = {
  key: SessionOpKey, gsop: GuideSessionOp, entity: string, op: string, action?: string, points: ModelPoint[],
}


// The session of each entity that takes a file in parts. It names operations of
// other entities, so every entity's points are final by now.
function applyParts(ctx: any) {
  const { guide } = ctx
  const entities = ctx.apimodel.main[KIT].entity
  for (const ename of sortedKeys(entities)) {
    const gsession = partsSession(guide?.entity?.[ename])
    if (null == gsession) {
      continue
    }
    const ops: Resolved[] = SESSION_OPS.flatMap((key) => {
      const gsop = sessionOp(gsession, key)
      if (null == gsop) {
        return []
      }
      const entity = textOf(gsop.entity) ?? ename
      const action = textOf(gsop.action)
      return [{ key, gsop, entity, action, ...modelPoints(guide, entities, entity, gsop.op, action) }]
    })

    const session: any = { dialect: DIALECT }
    for (const one of ops) {
      session[one.key] = modelSessionOp(ctx, ename, one)
    }
    const size = Object.fromEntries((['part', 'total', 'min', 'max', 'multiple', 'count'] as const)
      .map((key) => [key, gsession.size?.[key]])
      .filter(([, value]) => 'number' === typeof value || null != textOf(value)))
    if (0 < Object.keys(size).length) {
      session.size = size
    }
    const slot = gsession.slot
    if ('string' === typeof slot?.entity && 'string' === typeof slot?.action) {
      session.slot = { entity: slot.entity, action: slot.action }
    }
    entities[ename].session = session as ModelSession
    warnUnmet(ctx, ename, ops, session)
  }
}


function modelSessionOp(ctx: any, ename: string, one: Resolved): ModelSessionOp {
  const { key, gsop, entity, op, action, points } = one
  const named = modelFields(points, gsop.fields)
  const { first, list, item } = gsop as any
  const listed = 'complete' === key ? textOf(list) : undefined
  const listName = null == listed ? undefined : modelField(points, listed)
  const held = null == listed ? undefined : itemOf(item)
  const note = (text: string) =>
    ctx.warn?.({ note: `Session in parts on entity=${ename}: ${key} ${text}`, entity: ename, op })

  const routes = points.map((mpoint) => `${mpoint.m} ${mpoint.o}`).join(' or ')
  if (0 === points.length) {
    note(`is op=${op}` + (null == action ? '' : ` $action=${action}`) + ` on entity=${entity}, which the` +
      ' model does not have. Name another in guide.aontu.')
  }
  else {
    for (const name of named.unknown) {
      note(`gives \`${name}\` a value, which ${routes} has no argument or body field for.`)
    }
    if (null != listed && null == listName) {
      note(`lists the parts in \`${listed}\`, which ${routes} has no body field for.`)
    }
  }

  return {
    ...(entity === ename ? {} : { entity }),
    op,
    ...(null == action ? {} : { action }),
    ...('part' === key && 'number' === typeof first && 1 !== first ? { first } : {}),
    ...(0 === Object.keys(named.fields).length ? {} : { fields: named.fields }),
    ...(null == listed ? {} : { list: listName ?? listed }),
    ...(null == held ? {} : { item: held }),
  }
}


// A required argument that neither the session nor the caller gives a value. Of
// several points, a call reaches the one it has the arguments of.
function warnUnmet(ctx: any, ename: string, ops: Resolved[], session: any) {
  const { def, guide } = ctx
  const routes = ops.map((one) => one.points.map((mpoint) => pointRoute(guide, one.entity, mpoint)))
  const places = around(def, guide.entity[ename], ename, (['complete', 'part', 'abort', 'held'] as const)
    .flatMap((key) => routes[ops.findIndex((one) => key === one.key)] ?? []))
  ops.forEach(({ key, entity, op, points }, i) => {
    const given = [...Object.keys(session[key].fields ?? {}), session[key].list]
    const lacking = points.map((mpoint, j) => {
      const known = [...pointArgs(mpoint).map((marg) => marg.n), ...pointFields(mpoint)]
      return {
        mpoint, names: routeArgs(def, routes[i][j]).filter((arg) => arg.required && known.includes(arg.as) &&
          !given.includes(arg.as) && !needless(arg, routes[i][j], places, ename === entity)).map((arg) => arg.as),
      }
    }).sort((a, b) => a.names.length - b.names.length)[0]
    if (null != lacking && 0 < lacking.names.length) {
      ctx.warn?.({
        note: `Session in parts on entity=${ename}: ${key} gives no value to ` +
          lacking.names.map((name) => '`' + name + '`').join(', ') +
          `, which ${lacking.mpoint.m} ${lacking.mpoint.o} requires. Give it one in guide.aontu.`,
        entity: ename,
        op,
      })
    }
  })
}


// The entity without the points that take a part of a file: they send a slice
// of it, at the word of a session.
function withoutParts(entities: Record<string, ModelEntity>, ment: ModelEntity): ModelEntity {
  const taking = Object.values(entities).filter((one) => DIALECT === one?.session?.dialect)
    .flatMap((one) => ment.name === (one.session!.part?.entity ?? one.name) ? [one.session!.part!] : [])
  const op: any = { ...ment.op }
  for (const part of taking) {
    const points: ModelPoint[] = op[part.op]?.points ?? []
    const named = points.filter((mpoint) => part.action === mpoint.q?.$action)
    const moving = named.filter((mpoint) => true === mpoint.rb?.binary ||
      (mpoint.rb?.fields ?? []).some((field) => true === field.binary) ||
      (mpoint.bn?.link ?? []).some((link) => 'write' === link.dir))
    const kept = points.filter((mpoint) => !(0 < moving.length ? moving : named).includes(mpoint))
    op[part.op] = 0 === kept.length ? undefined : { ...op[part.op], points: kept }
  }
  return 0 === taking.length ? ment : { ...ment, op }
}


export {
  applyParts,
  modelFields,
  partsErrors,
  withoutParts,
}
