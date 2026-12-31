/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import { snakify } from 'jostraca'

import {
  activeActions, bodyRequestTransform, depluralize, fieldName, guideActive, guideOpName, guideParts,
  isParam, listItems, paramName, paramOf, propIsList, renameTarget, routeParams, sortedKeys,
} from '../utility'

import { arrayBodyField, verbActionName } from '../guide/heuristic01'

import { credentialHeaders } from '../credential'

import { paramSchema } from './args'

import {
  arrayCarrier, arrayRequestSchema, binarySchema, requestBody, requestFieldSchema, requestSchema,
} from './body'

import { composedFields, throughNull } from './field'

import { byCodePoint } from '../refcount'

import { flat, heldObjects, wordsOf } from './link'

import { asciiLower } from './top'

import { KIT } from '../types'

import type { Held } from './link'
import type { ModelEntity, ModelPoint, ModelSession, ModelSessionOp } from '../model'
import type { GuideSession, GuideSessionOp } from '../types'


const DIALECT = 'parts'

const SESSION_OPS = ['part', 'complete', 'abort', 'held'] as const

type SessionOpKey = typeof SESSION_OPS[number]

// What can stand in braces. A completion is of the whole file, which has no
// number, range, or offset, while an entry of its list is of one part.
const COMPUTED = ['number', 'range', 'offset', 'size', 'md5', 'sha1', 'sha256', 'sha512']
const COMPUTED_FOR = { part: COMPUTED, complete: COMPUTED.slice(3), abort: [], held: [] }
const COMPUTED_RE = /\{(?:number|range|offset|size|(?:md5|sha1|sha256|sha512)(?::hex)?)\}/g

const WRITES = ['POST', 'PUT', 'PATCH']

// How the bytes get to an operation: as its body, in a form, or by a link it answers.
const RAW = 0
const FORM = 1
const LINK = 2

const STRONG = 0
const MEDIUM = 1
const WEAK = 2

// The rank of operations whose paths are not those of the same upload.
const APART = 2

const OPENING_WORDS = ['create', 'start', 'init', 'initiate', 'begin', 'open']
const DONE_WORDS = ['complete', 'commit', 'finish', 'finalize', 'finalise']
const ABORT_WORDS = ['cancel', 'abort']
const UPLOAD_WORDS = [
  'upload', 'uploads', 'multipart', 'file', 'part', 'parts', 'chunk', 'chunks', 'session',
]

// Literals that a part's own variable follows, and those a list of parts is at.
const PART_LITERALS = ['parts', 'part', 'chunks', 'chunk', 'blocks', 'block', 'segments', 'segment']
const HELD_LITERALS = ['parts', 'part', 'chunks', 'blocks', 'segments']

const PART_LISTS = [
  'parts', 'partids', 'etags', 'blocks', 'blockids', 'blocklist', 'chunks', 'chunkids', 'segments',
  'segmentids',
]
const PART_SIZES = ['partsize', 'chunksize', 'blocksize', 'segmentsize']

const PART_NUMBER_RE = /^(part|chunk)(number|num|no|nr|index|idx|seq|sequence)$/
const PART_LIKE_RE =
  /^((part|chunk)(id)?|index|(block|segment)(number|num|no|nr|index|idx|seq|sequence|id)?)$/
const ENTRY_NUMBER_RE = /^(part|chunk|block|segment)(number|num|no|nr|index|idx|seq|sequence)$/
const ENTRY_COUNT_RE = /^(part|chunk|block|segment|number|num|no|nr|index|idx|seq|sequence)$/

const DIGEST_HEADERS = ['digest', 'contentdigest', 'reprdigest']
const DIGEST_RE = /^([\w-]+)=(:?)([A-Za-z0-9+/]+=*)(:?)$/

// The hash of each algorithm that a digest header names, and its length in Base64.
const DIGESTS = new Map([
  ['md5', { hash: 'md5', size: 24 }],
  ['sha', { hash: 'sha1', size: 28 }],
  ['sha-1', { hash: 'sha1', size: 28 }],
  ['sha-256', { hash: 'sha256', size: 44 }],
  ['sha-512', { hash: 'sha512', size: 88 }],
])

// What the arguments of the operation that takes a part, and the entries of the
// completion's list, hold by their names alone.
const PART_VALUES = new Map([
  ['contentrange', '{range}'], ['contentmd5', '{md5}'], ['contentlength', '{size}'],
])
const ENTRY_VALUES = new Map([['size', '{size}'], ['offset', '{offset}']])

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

type PartOp = { route: Route, numbers: Arg[], strength: number, way: number }

type Completion = { route: Route, list?: Arg, done: number }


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


// The values one operation is given, each under the words that name it, and
// what can stand in braces there.
function sessionValues(key: SessionOpKey, sop: any): { name: string, value: string, known: string[] }[] {
  const listed = [['', sop.fields, COMPUTED_FOR[key]], ['item ', sop.item, COMPUTED]] as [string, any, string[]][]
  return listed.flatMap(([at, held, known]) => null != held && 'object' === typeof held ?
    sortedKeys(held).map((name) => ({ name: at + '`' + name + '`', value: held[name], known })) :
    [{ name: at.trim(), value: held, known }]).filter(({ value }) => null != textOf(value))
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
      for (const { name, value, known } of sessionValues(key, sop)) {
        const rest = value.replace(COMPUTED_RE, (found) =>
          known.includes(found.slice(1, -1).split(':')[0]) ? '' : found)
        if (/[{}]/.test(rest)) {
          errs.push(where + `${key} gives ${name} the value \`${value}\`, and ` + (0 === known.length ?
            `no field of ${key} takes a value in braces` : 'what stands in braces' +
            (COMPUTED === known ? '' : ` in a field of ${key}`) + ` is one of ${known.join(', ')}`))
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


// The heuristic keeps a rename with its reason, guide.aontu as the name alone.
function renamesOf(gpath: any, kind: string): Record<string, any> {
  const renames = gpath?.rename?.[kind] ?? {}
  return Object.fromEntries(Object.keys(renames).map((name) => [name, renames[name]?.target ?? renames[name]]))
}


// Where an entity's records are: a plain path that ends in the record's key,
// or the path of an action, cut after it. A part's number is no such key.
function itemPaths(gent: any, plainOnly?: boolean): string[][] {
  const out: string[][] = []
  for (const path of sortedKeys(gent?.path ?? {}).filter((one) => guideActive(gent.path[one]))) {
    const segments = segmentsOf(path)
    const renames = renamesOf(gent.path[path], 'param')
    const vars = segments.map((segment, i) => isParam(segment) ? i : -1).filter((i) => 0 <= i)
    const key = vars.find((i) => 'id' === paramName(paramOf(segments[i]), renames)) ?? vars[vars.length - 1]
    const plain = 0 === Object.keys(activeActions(gent.path[path].action)).length
    if (null == key || (plain ? key !== segments.length - 1 : plainOnly) || (vars[0] < key &&
      (PART_LITERALS.includes(flat(segments[key - 1])) || PART_NUMBER_RE.test(flat(segments[key]))))) {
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


// A path with its variables unnamed, the same for each entity that has it.
function shapeOf(path: string[]): string {
  return path.map((segment) => isParam(segment) ? '{}' : segment).join('/')
}


// The entities that each item path belongs to. One that an entity has by an
// action alone is another's, where that has an operation on it.
function itemOwners(entities: any): Map<string, string[]> {
  const [all, plain] = [false, true].map((plainOnly) => {
    const owners = new Map<string, string[]>()
    for (const ename of sortedKeys(entities)) {
      for (const shape of itemPaths(entities[ename], plainOnly).map(shapeOf)) {
        owners.set(shape, [...owners.get(shape) ?? [], ename])
      }
    }
    return owners
  })
  return new Map([...all, ...plain])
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


// The arguments of a route's path, then its others.
function namedArgs(def: any, route: Route): Arg[] {
  const pathdef = def?.paths?.[route.path]
  const params = routeParams(pathdef, pathdef?.[route.method.toLowerCase()])
    .filter((param) => 'string' === typeof param?.name)
  const names = [...route.path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1])
  return [
    ...names.map((name): Arg => {
      const param = params.find((one) => 'path' === one.in && name === one.name)
      return {
        name, as: paramName(name, renamesOf(route.gpath, 'param')), at: 'path', required: true, bytes: false,
        schema: paramSchema(param), param,
      }
    }),
    ...params.filter((param) => ['query', 'header', 'cookie'].includes(param.in)).map((param): Arg => ({
      name: param.name, as: renameTarget(param.name, renamesOf(route.gpath, param.in)) ?? param.name,
      at: param.in, required: true === param.required, bytes: false, schema: paramSchema(param), param,
    })),
  ]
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
  return [...namedArgs(def, route), ...bodyArgs(def, route)]
}


function headerNamed(args: Arg[], name: string): boolean {
  return args.some((arg) => 'header' === arg.at && name === flat(arg.name))
}


function handsOut(route: Route): boolean {
  return Object.values<any>(route.gop?.link ?? {}).some((one) => 'write' === one?.dir && guideActive(one))
}


// How an operation takes bytes, if it does. A request that says which of a
// file's bytes it holds need not declare a body. A read takes them by a link alone.
function wayOf(def: any, route: Route): number {
  const writes = WRITES.includes(route.method)
  const body = !writes ? undefined : requestBody(def, route.method, route.path, textOf(route.gop?.body?.media))
  const form = (body?.fields ?? []).some((field) => true === field.binary)
  return [
    true === body?.binary || (writes && !form && headerNamed(namedArgs(def, route), 'contentrange')),
    form, handsOut(route),
  ].indexOf(true)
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
  const creates = routes.filter((route) => 'create' === route.op && ![RAW, FORM].includes(wayOf(def, route)) &&
    !taken.some((one) => null != one.action && route.path === one.path && route.method === one.method))
  // What needs a key does not open the session.
  const plain = creates.filter((route) => null == route.action &&
    !items.some((one) => beneath(segmentsOf(route.path), one)))
  const opening = plain.find(above) ??
    creates.find((route) => OPENING_WORDS.includes(wordsOf(route.action ?? '')[0])) ??
    creates.find(above) ?? plain[0]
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
    if ('' === at && Object.keys(props).includes(arg.as)) {
      return undefined
    }
    const key = propNamed(props, arg.name) ?? propNamed(props, arg.as)
    if (null != key) {
      return at + key
    }
  }
  return undefined
}


// An argument that is not the session's to give a value. A request's length is
// a part's size only where the part is what it sends.
function outside(def: any, arg: Arg, route: Route, places: Around, own: boolean, sends: boolean): boolean {
  if ('header' === arg.at) {
    const security = def.paths?.[route.path]?.[route.method.toLowerCase()]?.security ?? def.security
    return OWN_HEADERS.includes(flat(arg.name)) || (!sends && 'contentlength' === flat(arg.name)) ||
      credentialHeaders(def.components?.securitySchemes ?? def.securityDefinitions, security)
        .has(asciiLower(arg.name))
  }
  const place = placeOf(arg, route, places)
  return arg.bytes || 'shared' === place || ('key' === place && own && null == ownKeyPath(arg, places))
}


// A size that a part has to be given is its own, and not the file's that the
// record or the caller has. One that it can go without may mean the file's.
function ownSize(key: SessionOpKey, arg: Arg): boolean {
  return 'part' === key && arg.required && 'size' === flat(arg.name)
}


// One that opening the session requires as well, so its caller has it.
function callers(arg: Arg, route: Route, places: Around): boolean {
  return 'key' !== placeOf(arg, route, places) && places.opens.has(flat(arg.name))
}


function isNumeric(schema: any): boolean {
  return [throughNull(schema)?.type].flat().some((type) => 'integer' === type || 'number' === type)
}


// A product's part number is text, so the type decides with the name.
function countsParts(name: string, schema: any): boolean {
  return isNumeric(schema) && (['part', 'chunk'].includes(flat(name)) || PART_NUMBER_RE.test(flat(name)))
}


function isTag(name: string): boolean {
  return /(^| )(e ?|(part|chunk|block|segment)e)tag$/.test(wordsOf(name).join(' '))
}


// The operation that takes a part, by what numbers the part or by its path. The
// weaker names say so only beside an operation that completes the upload.
function partOp(def: any, route: Route): PartOp | undefined {
  const way = wayOf(def, route)
  if (0 > way) {
    return undefined
  }
  const segments = segmentsOf(route.path)
  const last = segments.length - 1
  const under = (i: number, literals: string[]) =>
    0 < i && literals.includes(flat(segments[i])) && segments.slice(0, i).some(isParam)
  const args = routeArgs(def, route)
  const strong = args.filter((arg) => PART_NUMBER_RE.test(flat(arg.name)) || countsParts(arg.name, arg.schema) ||
    ('path' === arg.at && segments.some((segment, i) => isParam(segment) && arg.name === paramOf(segment) &&
      under(i - 1, PART_LITERALS) && (last === i || handsOut(route)))))
  const weak = args.filter((arg) => PART_LIKE_RE.test(flat(arg.name)))
  const strength = 0 < strong.length || headerNamed(args, 'contentrange') ? STRONG :
    under(last, ['parts', 'chunks']) ? MEDIUM :
      0 < weak.length || ['blocks', 'segments'].includes(flat(segments[last] ?? '')) ? WEAK : undefined
  return null == strength ? undefined :
    { route, numbers: 0 < strong.length ? strong : weak.filter((arg) => !arg.bytes), strength, way }
}


// Where an action is named by one of these verbs, at its start or its end, and
// by an upload in its other words: which verb it is.
function actionVerb(action: string | undefined, verbs: string[]): number {
  const words = wordsOf(action ?? '')
  const at = [0, words.length - 1].find((i) => verbs.includes(words[i]) &&
    words.every((word, j) => i === j || UPLOAD_WORDS.includes(word)))
  return null == at ? -1 : verbs.indexOf(words[at])
}


function entryFields(list: Arg): any[] {
  return composedFields(listItems(list.schema)).sort((a, b) => byCodePoint(a.key$, b.key$))
}


// A list whose entries show what only the parts of an upload have.
function holdsReceipts(list: Arg): boolean {
  return 'etags' === flat(list.name) || entryFields(list).some((field) =>
    isTag(field.key$) || countsParts(field.key$, field))
}


// The action that completes an upload, by the parts that its body lists or by
// its name. An operation that is no action has the end of its path for a name.
function completionOp(def: any, route: Route, ending: string): Completion | undefined {
  const verb = actionVerb(route.action ?? ending, DONE_WORDS)
  if (null == route.action && 0 > verb) {
    return undefined
  }
  const list = bodyArgs(def, route).find((arg) => true === propIsList(arg.schema) &&
    (PART_LISTS.includes(flat(arg.name)) || ('manifest' === flat(arg.name) && holdsReceipts(arg))))
  return null == list && 0 > verb ? undefined : { route, list, done: 0 > verb ? DONE_WORDS.length : verb }
}


function byRank(a: number[], b: number[]): number {
  const at = a.findIndex((rank, i) => rank !== b[i])
  return 0 > at ? 0 : a[at] - b[at]
}


// The operations that say best that they belong to one upload, where `near` says
// how their paths fit together.
function bestPair(
  completions: Completion[], parts: PartOp[], near: (completion: Completion, part: PartOp) => number,
): [Completion, PartOp] | undefined {
  return completions.flatMap((completion) => parts
    .filter((part) => WEAK !== part.strength || null != completion.list)
    .map((part) => ({
      pair: [completion, part] as [Completion, PartOp],
      rank: [
        near(completion, part), null == completion.list ? 1 : 0, completion.done, part.strength, part.way,
      ],
    }))).filter(({ rank }) => APART !== rank[0]).sort((a, b) => byRank(a.rank, b.rank))[0]?.pair
}


function examplesOf(node: any): any[] {
  const examples = node?.examples
  const listed = Array.isArray(examples) ? examples :
    null != examples && 'object' === typeof examples ? sortedKeys(examples).map((key) => examples[key]) : []
  return [node?.example, ...listed.map((one) => one?.value ?? one), node?.default]
}


// A digest header, with the hash in place of the one its example shows.
function digestOf(arg: Arg): string | undefined {
  if ('header' !== arg.at || !DIGEST_HEADERS.includes(flat(arg.name))) {
    return undefined
  }
  for (const example of [...examplesOf(arg.param), ...examplesOf(arg.schema)]) {
    const [, algorithm, open, value, close] = 'string' === typeof example ? example.match(DIGEST_RE) ?? [] : []
    const digest = DIGESTS.get(String(algorithm).toLowerCase())
    if (null != digest && open === close && value.length === digest.size) {
      return `${algorithm}=${open}{${digest.hash}}${close}`
    }
  }
  return undefined
}


// The value of each argument of one operation, by the definition's name for
// it, and the required ones that nothing gives a value.
function fill(
  def: any, key: SessionOpKey, route: Route, places: Around, own: boolean, part?: PartOp, list?: Arg,
): { fields: Record<string, string>, lacking: string[] } {
  const fields: Record<string, string> = {}
  const lacking: string[] = []
  const sends = 'part' === key && LINK !== part?.way
  for (const arg of routeArgs(def, route)) {
    const place = placeOf(arg, route, places)
    if (outside(def, arg, route, places, own, sends) ||
      ('complete' === key && 'body' === arg.at && list?.name === arg.name)) {
      continue
    }
    const taking = 'part' !== key || null != place ? undefined :
      part?.numbers.some((one) => one.at === arg.at && one.name === arg.name) ? '{number}' :
        ownSize(key, arg) ? '{size}' : PART_VALUES.get(flat(arg.name))
    const value = taking ?? (['part', 'complete'].includes(key) ? digestOf(arg) : undefined) ??
      (!arg.required ? undefined : 'key' !== place ? recordPath(places, arg.name) :
        own ? ownKeyPath(arg, places) : recordPath(places, arg.name, 'id') ?? 'id')
    if (null != value) {
      fields[arg.name] = value
    }
    else if (arg.required && !callers(arg, route, places)) {
      lacking.push(arg.name)
    }
  }
  return { fields, lacking }
}


function answersTag(def: any, route: Route): boolean {
  const responses = def.paths?.[route.path]?.[route.method.toLowerCase()]?.responses ?? {}
  return Object.keys(responses).some((status) => /^2/.test(status) &&
    Object.keys(responses[status]?.headers ?? {}).some((name) => 'etag' === flat(name)))
}


// What an entry of the completion's list holds, and the names in it that
// nothing gives a value. It holds nothing named where it is the part's record.
function entryItem(def: any, list: Arg, part?: PartOp): { item?: string | Record<string, string>, lacking: string[] } {
  const route = part?.route
  const records = null == route ? [] : heldObjects(def, route.method, route.path, route.gop?.transform?.res)
  const read = (...names: string[]) => recordPath({ item: [], records, opens: new Set() }, ...names)
  const fields = entryFields(list)
  if (0 === fields.length) {
    const item = 'etags' === flat(list.name) ? read('etag') ?? 'header:etag' :
      read(depluralize(snakify(list.name)), 'id')
    return null == item ? { lacking: [list.name] } : { item, lacking: [] }
  }

  const own = sortedKeys(records[0]?.props ?? {})
  if (own.length === fields.length && fields.every((field, i) => own[i] === field.key$)) {
    return { lacking: [] }
  }
  const item: Record<string, string> = {}
  const lacking: string[] = []
  for (const field of fields.filter((one) => true !== one.readOnly)) {
    const name = flat(field.key$)
    const numbers = ENTRY_NUMBER_RE.test(name) || (ENTRY_COUNT_RE.test(name) && isNumeric(field)) ||
      (part?.numbers ?? []).some((arg) => name === flat(arg.name))
    const tag = isTag(field.key$)
    const held = !tag ? undefined : records.flatMap(({ at, props }) =>
      sortedKeys(props).filter((key) => isTag(key) && !key.includes('.')).map((key) => at + key))[0]
    const value = numbers ? '{number}' : read(field.key$) ?? held ?? (!tag ? ENTRY_VALUES.get(name) :
      null != route && (LINK === part?.way || answersTag(def, route)) ? 'header:etag' : undefined)
    if (null != value) {
      item[field.key$] = value
    }
    else if (true === field.required || tag) {
      lacking.push(field.key$)
    }
  }
  return 0 < Object.keys(item).length ? { item, lacking } :
    { lacking: 0 < lacking.length ? lacking : [list.name] }
}


// The session of an entity whose upload these operations take part in. One of
// the two alone, or a value that is missing, leaves it off with the reason.
function partsOf(
  def: any, gent: any, ename: string, routes: Route[], completion?: Completion, part?: PartOp,
): GuideSession {
  const places = around(def, gent, ename, [completion?.route, part?.route].filter((one) => null != one))
  const { item } = places
  const why: Record<string, string[]> = { 'parts-weak': [], 'parts-fill': [], 'parts-item': [] }

  const operation = (key: SessionOpKey, route: Route | undefined, more: any = {}): any => {
    if (null == route) {
      return undefined
    }
    const { fields, lacking } = fill(def, key, route, places, ename === route.entity, part, completion?.list)
    const optional = 'abort' === key || 'held' === key
    if (!optional) {
      why['parts-fill'].push(...lacking)
    }
    return {
      ...(optional && 0 < lacking.length ? { active: false, why_inactive: 'parts-fill: ' + lacking.join(', ') } : {}),
      ...(ename === route.entity ? {} : { entity: route.entity }),
      op: route.op,
      ...(null == route.action ? {} : { action: route.action }),
      ...(0 === Object.keys(fields).length ? {} : { fields }),
      ...more,
    }
  }

  const count = part?.numbers.map((arg) => throughNull(arg.schema)).find(isNumeric)
  const first = 0 === count?.minimum && true !== count.exclusiveMinimum ? 0 : 1
  const list = completion?.list
  const entry = null == list ? { lacking: [] } : entryItem(def, list, part)
  why['parts-item'].push(...entry.lacking)

  const own = routes.filter((route) => ename === route.entity && beneath(segmentsOf(route.path), item))
  const abort = own.find((route) => 'remove' === route.op && null == route.action && 0 < item.length &&
    samePath(segmentsOf(route.path), item)) ??
    own.find((route) => WRITES.includes(route.method) && 0 <= actionVerb(route.action, ABORT_WORDS))
  const held = routes.find((route) => {
    const path = segmentsOf(route.path)
    return 'list' === route.op && 0 < item.length && item.length + 1 === path.length && beneath(path, item) &&
      HELD_LITERALS.includes(flat(path[item.length]))
  })

  const session: GuideSession = {
    dialect: DIALECT,
    part: operation('part', part?.route, 0 === first ? { first } : {}),
    complete: operation('complete', completion?.route, null == list ? {} :
      { list: list.name, ...(null == entry.item ? {} : { item: entry.item }) }),
    abort: operation('abort', abort),
    held: operation('held', held),
  }

  const size = {
    part: places.records.flatMap(({ at, props }) => sortedKeys(props)
      .filter((name) => PART_SIZES.includes(flat(name)) && isNumeric(props[name])).map((name) => at + name))[0],
    count: Number.isSafeInteger(count?.maximum) && first <= count.maximum && true !== count.exclusiveMaximum ?
      count.maximum - first + 1 : undefined,
  }
  if (null != size.part || null != size.count) {
    session.size = size
  }

  const reasons = sortedKeys(why).filter((reason) => 0 < why[reason].length)
    .map((reason) => reason + ': ' + [...new Set(why[reason])].join(', '))
  if (null == part || null == completion || 0 < reasons.length) {
    session.active = false
    session.why_inactive = [...(null == part || null == completion ? ['parts-weak'] : []), ...reasons].join('; ')
  }
  return session
}


// Guide stage: an entity whose upload arrives in parts, by an operation that
// takes a part and one that completes it, is a session. Either without the other
// leaves the session switched off, where it says enough by itself.
function markParts(guide: any, def: any) {
  if (null == def?.paths) {
    return
  }
  const entities = guide?.entity ?? {}
  const names = sortedKeys(entities)
  const owners = itemOwners(entities)
  const owning = (item: string[]) => owners.get(shapeOf(item)) ?? []
  const free = (item: string[]) =>
    owning(item).some((ename) => null != entities[ename].session) ? undefined : owning(item)[0]
  // The item paths that an operation's path extends, the longest first, and the
  // longest of one entity's.
  const above = (route: Route) => segmentsOf(route.path).map((_, i, path) => path.slice(0, path.length - i))
    .filter((item) => 0 < owning(item).length)
  const itemFor = (ename: string, route: Route) => above(route).find((item) => owning(item).includes(ename)) ?? []

  const routes = names.flatMap((ename) => routesOf(entities[ename], ename))
    .sort((a, b) => byCodePoint(a.path, b.path))
  const writes = routes.filter((route) => WRITES.includes(route.method))
  // Of two that hand out the same link, the write goes first.
  const parts = [...writes, ...routes.filter((route) => !WRITES.includes(route.method))]
    .map((route) => partOp(def, route)).filter((one) => null != one)
  const completions = writes.map((route) => {
    const path = segmentsOf(route.path)
    const ending = path.slice(above(route)[0]?.length ?? path.length)
    return completionOp(def, route, ending.some(isParam) ? '' : verbActionName(ending))
  }).filter((one) => null != one)

  // Each operation of a pair, with the length of the item path that the pair is at.
  const paired = new Map<PartOp | Completion, number>()
  const mark = (ename: string, completion?: Completion, part?: PartOp) => {
    entities[ename].session = partsOf(def, entities[ename], ename, routes, completion, part)
  }
  const pair = (ename: string, own: Completion[], near: (completion: Completion, part: PartOp) => number) => {
    const best = bestPair(own, parts, near)
    if (null != best) {
      best.forEach((one) => paired.set(one, itemFor(ename, one.route).length))
      mark(ename, ...best)
    }
  }

  for (const ename of names.filter((one) => null == entities[one].session)) {
    pair(ename, completions.filter(({ route }) => null != route.action && ename === route.entity),
      ({ route }, part) => {
        const item = itemFor(ename, part.route)
        return ename !== part.route.entity && 0 === item.length ? APART : samePath(item, itemFor(ename, route)) ? 0 : 1
      })
  }

  // What completes the upload can answer the file that it became, and is then an
  // operation of the file's entity. The upload is what both paths are beneath.
  const others = completions.filter((one) => !paired.has(one)).flatMap((completion) => {
    const item = above(completion.route).find((one) => parts.some((part) =>
      beneath(segmentsOf(part.route.path), one)))
    const ename = null == item ? undefined : free(item)
    return null == item || null == ename ? [] : [{ completion, item, ename }]
  }).sort((a, b) => b.item.length - a.item.length)
  for (const ename of new Set(others.map((one) => one.ename))) {
    const own = new Map(others.filter((one) => ename === one.ename).map(({ completion, item }) => [completion, item]))
    pair(ename, [...own.keys()], (completion, part) => {
      const item = own.get(completion)!
      return beneath(segmentsOf(part.route.path), item) && (paired.get(part) ?? 0) < item.length ? 0 : APART
    })
  }

  for (const part of parts.filter((one) => STRONG === one.strength && !paired.has(one))
    .sort((a, b) => a.way - b.way)) {
    const owner = [part.route.entity, ...names].map((ename) => ({ ename, depth: itemFor(ename, part.route).length }))
      .sort((a, b) => b.depth - a.depth)[0].ename
    if (null == entities[owner].session) {
      mark(owner, undefined, part)
    }
  }

  for (const completion of completions.filter((one) => !paired.has(one) && null != one.list &&
    (DONE_WORDS.length > one.done || holdsReceipts(one.list))).sort((a, b) => a.done - b.done)) {
    const { route } = completion
    const owner = null == route.action ? free(above(route)[0]) : route.entity
    if (null != owner && null == entities[owner].session) {
      mark(owner, completion)
    }
  }
}


function pointArgs(mpoint: ModelPoint): any[] {
  return (['params', 'query', 'header', 'cookie'] as const).flatMap((kind) => mpoint.g?.[kind] ?? [])
}


function pointFields(mpoint: ModelPoint): string[] {
  return [...(Array.isArray(mpoint.bf) ? mpoint.bf : []), ...(mpoint.rb?.fields ?? []).map((field) => field.name)]
}


function pointNames(mpoint: ModelPoint): string[] {
  return [...pointArgs(mpoint).map((marg) => marg.n), ...pointFields(mpoint)]
}


// The model's name for a body field, by the definition's spelling or by its own.
function modelField(points: ModelPoint[], name: string): string | undefined {
  const fields = points.flatMap(pointFields)
  return fields.find((field) => name === field) ?? fields.find((field) => fieldName(name) === field)
}


// The model's names for what the definition calls so, which can be a path's
// argument and a body field at once, or else for the one that a header or the
// model has under this name. Also whether it is the definition's spelling.
function modelNames(points: ModelPoint[], name: string): { names: string[], wire: boolean } {
  const spelled = (marg: any) => String(marg.or ?? marg.n)
  for (const mpoint of points) {
    const exact = pointArgs(mpoint).filter((marg) => name === spelled(marg)).map((marg) => String(marg.n))
    if (0 < exact.length) {
      return { names: [...new Set([...exact, modelField([mpoint], name) ?? exact[0]])], wire: true }
    }
  }
  const args = points.flatMap(pointArgs)
  const arg = args.find((marg) => 'header' === marg.k && asciiLower(name) === asciiLower(spelled(marg))) ??
    args.find((marg) => name === marg.n)
  const found = arg?.n ?? modelField(points, name)
  return null == found ? { names: [], wire: false } : { names: [found], wire: null == arg && name !== found }
}


// Each value under the model's name for its argument, and the names that match
// none. The heuristic spells a name as the definition does, so of two for one
// argument the other is the author's.
function modelFields(points: ModelPoint[], fields: any): { fields: Record<string, string>, unknown: string[] } {
  const named = sortedKeys(fields ?? {}).map((key) => ({ key, value: fields[key], ...modelNames(points, key) }))
    .sort((a, b) => Number(b.wire) - Number(a.wire))
  const given = new Map(named.flatMap(({ key, value, names }) =>
    (0 < names.length ? names : [key]).map((name): [string, any] => [name, value])))
  return {
    fields: Object.fromEntries([...given].filter(([, value]) => 'string' === typeof value)),
    unknown: named.filter(({ value, names }) => 0 === names.length && 'string' === typeof value)
      .map(({ key }) => key),
  }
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


// The points of a guide operation, first the one that suits best what it is
// given, and the model's name for it. That can be another: a patch without a
// plain update and a create of actions only join the update, and of routes that
// a call cannot tell apart all but one take an action.
function modelPoints(
  guide: any, entities: any, ename: string, gsop: any, own: boolean,
): Pick<Resolved, 'op' | 'action' | 'points'> {
  const asked = { op: gsop.op, action: textOf(gsop.action) }
  const given = [...sortedKeys(gsop.fields ?? {}), textOf(gsop.list)].filter((name) => null != name)
  // An operation of another entity is given every key that it requires.
  const apart = (mpoint: ModelPoint) => {
    const names = given.map((name) => modelNames([mpoint], name).names)
    const lacking = own ? [] : mpoint.q.exist.filter((name) => !names.flat().includes(name))
    return names.filter((one) => 0 === one.length).length + lacking.length
  }

  const mops = entities[ename]?.op ?? {}
  const all = sortedKeys(mops).flatMap((op) => (mops[op]?.points ?? []).map((mpoint: ModelPoint) => {
    const action = mpoint.q.$action
    return { op, action, mpoint, rank: [apart(mpoint), asked.op === op && asked.action === action ? 0 : 1] }
  }))
  const routes = routesOf(guide.entity[ename], ename)
    .filter((route) => asked.op === route.op && asked.action === route.action)
  const routed = all.filter(({ mpoint }) => routes.some((route) =>
    mpoint.o === route.path && String(mpoint.m).toUpperCase() === route.method))
  const found = (0 < routed.length ? routed : all.filter(({ rank }) => 0 === rank[1]))
    .sort((a, b) => byRank(a.rank, b.rank))
  const { op, action } = found[0] ?? asked
  const points = found.filter((one) => op === one.op && action === one.action).map(({ mpoint }) => mpoint)
  return { op, action, points }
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
      return [{ key, gsop, entity, ...modelPoints(guide, entities, entity, gsop, ename === entity) }]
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
      const known = pointNames(mpoint)
      return {
        mpoint, names: routeArgs(def, routes[i][j]).filter((arg) => arg.required && known.includes(arg.as) &&
          !given.includes(arg.as) && (ownSize(key, arg) || !callers(arg, routes[i][j], places)) &&
          !outside(def, arg, routes[i][j], places, ename === entity,
            'part' === key && LINK !== wayOf(def, routes[i][j]))).map((arg) => arg.as),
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
    // The whole file can go by the same operation, which then lacks what a part is given.
    const lacking = (mpoint: ModelPoint) =>
      Object.keys(part.fields ?? {}).filter((name) => !pointNames(mpoint).includes(name)).length
    const taken = 0 < moving.length ? moving : named
    const least = Math.min(...taken.map(lacking))
    const kept = points.filter((mpoint) => !taken.includes(mpoint) || least < lacking(mpoint))
    op[part.op] = 0 === kept.length ? undefined : { ...op[part.op], points: kept }
  }
  return 0 === taking.length ? ment : { ...ment, op }
}


export {
  applyParts,
  markParts,
  modelFields,
  modelPoints,
  partsErrors,
  withoutParts,
}
