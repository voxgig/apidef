/* Copyright (c) 2026 Voxgig, MIT License */

import { snakify } from 'jostraca'

import type { TransformResult, Transform } from '../transform'

import { KIT } from '../types'

import type { KitModel } from '../types'

import type { PathSegment } from '../desc'

import type {
  ModelArea,
  ModelEntity,
  ModelRelationLink,
} from '../model'

import { depluralize, fieldName, guideActive, sortedKeys } from '../utility'

import { byCodePoint } from '../refcount'


type Reference = { entity: string, via: string }

type References = { query: Reference[], body: Reference[], field: Reference[] }

type AreaPath = { plain: boolean, candidates: string[] }

type AreaReading = {
  run: string[]
  area: Record<string, string>
  segment: Record<string, string>
}



const REFERENCE_KINDS = ['query', 'body', 'field'] as const

const VERSION_LITERAL = /^v?\d+([._-]\d+)*[._-]?((alpha|beta|preview|rc)\d*)?$/i

// A snakified name that an aontu path can hold as one segment.
const AREA_NAME = /^[A-Za-z0-9_]+$/


const relationTransform: Transform = async function(
  ctx: any,
): Promise<TransformResult> {
  const { apimodel, guide } = ctx
  const kit: KitModel = apimodel.main[KIT]

  // A GraphQL root field has no path, and its links are not read.
  if (true === ctx.def?.graphql) {
    return { ok: true, msg: 'relation' }
  }

  const names = sortedKeys(kit.entity)
  const entities = new Set(names)
  const paths = new Map<string, PathSegment[][]>(names.map((name) =>
    [name, (guideOf(guide, name).paths$ ?? []).map((path: any) => path.segments)]))

  const chains = new Map<string, ModelRelationLink[][]>(names.map((name) =>
    [name, pathChains(name, entities, paths.get(name)!)]))

  for (const name of names) {
    const ment: ModelEntity = kit.entity[name]
    const read = entityChains(name, chains, references(ment, entities))
    ment.relations = { ...ment.relations, ancestors: guideLinks(ctx, name, read, entities) }
  }

  const areas = readAreas(paths)
  const spelled = new Map<string, string>()
  const dropped = guide.area ?? {}
  const linked = new Set<string>()

  for (const name of names) {
    const area = guideArea(ctx, name, own(areas.area, name), spelled)
    if (null != area && guideActive(own(dropped, area))) {
      kit.entity[name].relations.area = area
      linked.add(area)
    }
  }

  kit.area = Object.fromEntries([...linked].sort(byCodePoint).map((name) =>
    [name, { name, segment: own(areas.segment, name) ?? spelled.get(name) } as ModelArea]))

  return { ok: true, msg: 'relation ' + names.join(' ') }
}


function guideOf(guide: any, name: string): any {
  return own(guide?.entity, name) ?? {}
}


// An entity may be named for a property every object inherits.
function own(map: any, key: string): any {
  return null != map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined
}


// The guide's corrections to the chains read for an entity: a link it
// switches off is taken out, one the definition does not give is added, and
// one read from a query argument, body field or record field takes the
// declared kind.
function guideLinks(
  ctx: any,
  entity: string,
  chains: ModelRelationLink[][],
  entities: ReadonlySet<string>,
): ModelRelationLink[][] {
  const relation = guideOf(ctx.guide, entity).relation ?? {}
  const active = chains.map((chain) =>
    chain.filter((link) => guideActive(own(relation, link.entity))))
  const pathed = combineChains(active.filter((chain) => !isReference(chain)))
  const referenced = new Map<string, ModelRelationLink>(active.filter(isReference)
    .map((chain) => [chain[0].entity, chain[0]]))

  for (const other of sortedKeys(relation)) {
    const declared = relation[other]
    const onPath = pathed.some((chain) => chain.some((link) => other === link.entity))
    // An entry that gives nothing for a link that was read declares nothing.
    const kept = null == declared?.kind && null == declared?.via &&
      (onPath || referenced.has(other))
    if (!guideActive(declared) || kept) {
      continue
    }

    const refused =
      null == declared?.kind ? 'gives no kind' :
        other === entity ? 'names the entity itself' :
          !entities.has(other) ? 'names no active entity' :
            onPath ? 'is already read from the paths of ' + entity : null

    if (null != refused) {
      ctx.warn?.({
        note: 'guide relation `' + other + '` of entity `' + entity + '` ' + refused +
          ': no link is added',
        entity,
        relation: other,
      })
      continue
    }

    referenced.set(other, {
      kind: declared.kind,
      ...('string' === typeof declared.via && '' !== declared.via ? { via: declared.via } : {}),
      entity: other,
    })
  }

  return [...pathed, ...[...referenced.keys()].sort(byCodePoint)
    .map((other) => [referenced.get(other)!])]
}


function isReference(chain: ModelRelationLink[]): boolean {
  return 1 === chain.length && (REFERENCE_KINDS as readonly string[]).includes(chain[0].kind)
}


// The area the guide gives an entity, else the one read from its paths. The
// guide's spellings of each name are kept for an area no path gives.
function guideArea(
  ctx: any,
  entity: string,
  inferred: string | undefined,
  spelled: Map<string, string>,
): string | undefined {
  const given = guideOf(ctx.guide, entity).area
  if (false === given) {
    return undefined
  }
  if ('string' !== typeof given) {
    return inferred
  }

  const name = snakify(given)
  if (!AREA_NAME.test(name)) {
    ctx.warn?.({
      note: 'guide area `' + given + '` of entity `' + entity + '` is not a name an area' +
        ' can take: the area read from its paths is kept',
      entity,
      area: given,
    })
    return inferred
  }

  const first = spelled.get(name)
  if (null == first || byCodePoint(given, first) < 0) {
    spelled.set(name, given)
  }
  return name
}


function references(ment: ModelEntity, entities: ReadonlySet<string>): References {
  return {
    query: queryReferences(ment, entities),
    body: bodyReferences(ment, entities),
    field: fieldReferences(ment, entities),
  }
}


function activePoints(ment: ModelEntity, opname: string): any[] {
  return ((ment.op as any)?.[opname]?.points ?? [])
    .filter((point: any) => false !== point.a && null == point.q?.$action)
}


// The argument is tested under the definition's spelling: the model name is
// depluralized, and would read a list of ids as one.
function queryReferences(ment: ModelEntity, entities: ReadonlySet<string>): Reference[] {
  const found: Reference[] = []
  for (const opname of ['list', 'load']) {
    for (const point of activePoints(ment, opname)) {
      for (const arg of point.g?.query ?? []) {
        const via = arg.or ?? arg.n
        const entity = true === arg.r && false !== arg.a ? idTarget(via, entities) : undefined
        if (null != entity) {
          found.push({ entity, via })
        }
      }
    }
  }
  return found
}


// Required as the field step settles it for the operation.
function bodyReferences(ment: ModelEntity, entities: ReadonlySet<string>): Reference[] {
  const found: Reference[] = []
  for (const opname of ['create', 'update', 'patch']) {
    for (const point of activePoints(ment, opname)) {
      const sent: string[] = (Array.isArray(point.bf) ? point.bf : [])
        .concat((point.rb?.fields ?? []).map((field: any) => fieldName(field.name)))
      for (const via of sent) {
        const field: any = own(ment.fields, via)
        const entity = true === (field?.op?.[opname]?.req ?? field?.r) ?
          idTarget(via, entities) : undefined
        if (null != entity) {
          found.push({ entity, via })
        }
      }
    }
  }
  return found
}


function fieldReferences(ment: ModelEntity, entities: ReadonlySet<string>): Reference[] {
  const found: Reference[] = []
  for (const via of sortedKeys(ment.fields)) {
    const entity = false !== (ment.fields[via] as any)?.a ? idTarget(via, entities) : undefined
    if (null != entity) {
      found.push({ entity, via })
    }
  }
  return found
}


// The entity a path literal names the collection of (ADR-001).
function collectionOf(lit: string): string {
  return depluralize(snakify(lit))
}


// Where a path holds the entity's own collection: the literal before its id,
// else the last literal naming it, else the last literal; -1 for none.
function ownSegmentIndex(segments: PathSegment[], entity: string): number {
  const id = segments.findIndex((segment) => 'id' === segment.var)
  for (let i = id - 1; 0 <= i; i--) {
    if (null != segments[i].lit) {
      return i
    }
  }

  let last = -1
  for (let i = segments.length - 1; 0 <= i; i--) {
    const lit = segments[i].lit
    if (null != lit) {
      if (entity === collectionOf(lit)) {
        return i
      }
      last = -1 === last ? i : last
    }
  }
  return last
}


// The links one path gives an entity, root first.
function pathLinks(
  segments: PathSegment[],
  entity: string,
  entities: ReadonlySet<string>,
): ModelRelationLink[] {
  const links: ModelRelationLink[] = []
  const end = ownSegmentIndex(segments, entity)
  for (let i = 0; i < end; i++) {
    const lit = segments[i].lit
    const other = null == lit ? entity : collectionOf(lit)
    if (other !== entity && entities.has(other)) {
      links.push({ kind: null != segments[i + 1].var ? 'param' : 'segment', entity: other })
    }
  }
  return links
}


// Shortest first; a chain a later one ends with, or repeats, is dropped.
function combineChains(chains: ModelRelationLink[][]): ModelRelationLink[][] {
  const sorted = chains.filter((chain) => 0 < chain.length).sort((a, b) => a.length - b.length)
  return sorted.filter((chain, j) =>
    !sorted.slice(j + 1).some((later) => endsWith(later, chain)))
}


function endsWith(chain: ModelRelationLink[], end: ModelRelationLink[]): boolean {
  const from = chain.length - end.length
  return 0 <= from && end.every((link, i) =>
    link.kind === chain[from + i].kind && link.entity === chain[from + i].entity)
}


function pathChains(
  entity: string,
  entities: ReadonlySet<string>,
  paths: PathSegment[][],
): ModelRelationLink[][] {
  return combineChains(paths.map((segments) => pathLinks(segments, entity, entities)))
}


// The entity whose id a parameter or field name holds: the name before a
// closing `_id`, with no role before it and no plural.
function idTarget(name: string, entities: ReadonlySet<string>): string | undefined {
  const snake = snakify(name)
  const target = snake.endsWith('_id') ? snake.slice(0, -3) : ''
  return entities.has(target) ? target : undefined
}


// An entity's chains: those of its paths, then one link for each other entity
// a query argument, body field or record field names, by entity name. An
// entity the paths already relate, either way round, takes no such link.
function entityChains(
  entity: string,
  chains: ReadonlyMap<string, ModelRelationLink[][]>,
  found: References,
): ModelRelationLink[][] {
  const pathed = chains.get(entity) ?? []
  const above = new Set(pathed.flat().map((link) => link.entity))
  const below = (other: string) => (chains.get(other) ?? [])
    .some((chain) => chain.some((link) => entity === link.entity))

  const referenced = new Map<string, ModelRelationLink>()
  for (const kind of REFERENCE_KINDS) {
    for (const ref of found[kind]) {
      if (ref.entity !== entity && !above.has(ref.entity) && !referenced.has(ref.entity) &&
        !below(ref.entity)) {
        referenced.set(ref.entity, { kind, via: ref.via, entity: ref.entity })
      }
    }
  }

  return [...pathed, ...[...referenced.keys()].sort(byCodePoint)
    .map((other) => [referenced.get(other)!])]
}


function versionLiteral(lit: string): boolean {
  return VERSION_LITERAL.test(lit)
}


// The literals most entities' paths open with, one position at a time: a
// literal joins while more than half of the entities hold it there, below
// their own segment and after the run so far.
function leadingRun(paths: ReadonlyMap<string, PathSegment[][]>): string[] {
  const run: string[] = []
  for (; ;) {
    const at = run.length
    const votes = new Map<string, Set<string>>()
    for (const [entity, list] of paths) {
      for (const segments of list) {
        const lit = segments[at]?.lit
        if (null != lit && at < ownSegmentIndex(segments, entity) &&
          run.every((part, i) => part === segments[i].lit)) {
          votes.set(lit, (votes.get(lit) ?? new Set()).add(entity))
        }
      }
    }
    const most = [...votes.keys()]
      .filter((lit) => paths.size < 2 * votes.get(lit)!.size).sort(byCodePoint)
    if (0 === most.length) {
      return run
    }
    run.push(most[0])
  }
}


// The segments of a path that could be its entity's area, outermost first:
// literals after the last one naming an entity and before the entity's own.
function areaCandidates(
  segments: PathSegment[],
  entity: string,
  entities: ReadonlySet<string>,
  run: string[],
): string[] {
  const end = ownSegmentIndex(segments, entity)
  let start = 0
  for (let i = 0; i < end; i++) {
    const lit = segments[i].lit
    if (null != lit && entities.has(collectionOf(lit))) {
      start = i + 1
    }
  }
  return segments.slice(start, Math.max(start, end))
    .map((segment) => segment.lit)
    .filter((lit): lit is string => null != lit && !run.includes(lit) &&
      !versionLiteral(lit) && AREA_NAME.test(snakify(lit)))
}


// A path's candidates, and whether it ends at the entity's own segment.
function areaPath(
  segments: PathSegment[],
  entity: string,
  entities: ReadonlySet<string>,
  run: string[],
): AreaPath {
  const end = ownSegmentIndex(segments, entity)
  return {
    plain: 0 <= end && segments.slice(end + 1).every((later) => null == later.lit),
    candidates: areaCandidates(segments, entity, entities, run),
  }
}


// The name of the first candidate of the first path that every path holds,
// reading the paths that end at the entity's own segment when there are any.
function entityArea(paths: AreaPath[]): string | undefined {
  const plain = paths.filter((path) => path.plain)
  const read = (0 < plain.length ? plain : paths)
    .map((path) => path.candidates.map((lit) => snakify(lit)))
  return read[0]?.find((name) => read.every((held) => held.includes(name)))
}


// The areas a definition's paths give: the leading run left out, each
// entity's area, and the first spelling in code point order of every name.
function readAreas(paths: ReadonlyMap<string, PathSegment[][]>): AreaReading {
  const entities = new Set(paths.keys())
  const run = leadingRun(paths)
  const area: Record<string, string> = Object.create(null)
  const segment: Record<string, string> = Object.create(null)

  for (const [entity, list] of paths) {
    const read = list.map((segments) => areaPath(segments, entity, entities, run))

    for (const lit of read.flatMap((path) => path.candidates)) {
      const name = snakify(lit)
      if (null == segment[name] || byCodePoint(lit, segment[name]) < 0) {
        segment[name] = lit
      }
    }

    const name = entityArea(read)
    if (null != name) {
      area[entity] = name
    }
  }

  return { run, area, segment }
}


export type {
  Reference,
  References,
  AreaPath,
  AreaReading,
}


export {
  relationTransform,
  ownSegmentIndex,
  pathLinks,
  combineChains,
  pathChains,
  idTarget,
  entityChains,
  versionLiteral,
  leadingRun,
  areaCandidates,
  areaPath,
  entityArea,
  readAreas,
}
