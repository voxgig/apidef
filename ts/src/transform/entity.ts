

import { each, snakify } from 'jostraca'

import type { TransformResult, Transform } from '../transform'

import { KIT } from '../types'

import type { KitModel } from '../types'

import type {
  GuideEntity,
  GuidePath,
} from '../types'

import type {
  PathDesc,
  PathSegment,
} from '../desc'

import type {
  ModelEntity,
} from '../model'

import {
  activeActions, canonize, cmpRefName, depluralize, foldName, guideActive, guideOpName, guideParts, guidePath, isParam,
  literalName, prefixLeadingDigit, selectorParts, selectorPath,
  paramName, paramOf, READ_METHODS, routeParams,
} from '../utility'

import { byCodePoint } from '../refcount'



const entityTransform: Transform = async function(
  ctx: any,
): Promise<TransformResult> {
  const { apimodel, guide } = ctx
  const kit: KitModel = apimodel.main[KIT]

  let msg = ''

  each(guide.entity, (guideEntity: GuideEntity, entname: string) => {
    if (!guideActive(guideEntity)) {
      ctx.log.debug({ point: 'guide-entity', note: entname, active: false })
      return
    }

    ctx.log.debug({ point: 'guide-entity', note: entname })

    const graphql = true === ctx.def?.graphql

    if (graphql) {
      resolveFieldList(guideEntity, ctx.def)
    }
    else {
      resolvePathList(guideEntity, ctx.def)
    }

    // The relation step fills the links, once every entity is settled.
    const modelent: ModelEntity = {
      name: entname,
      op: {},
      fields: {},
      relations: { ancestors: [] },
    }

    kit.entity[entname] = modelent

    msg += guideEntity.name + ' '
  })

  return { ok: true, msg }
}


type CollectionOwner = {
  ename: string
  depth: number
  route: string
  item: boolean
}


// Move a collection path ("/X", "/api/v1/X", a trailing slash allowed) onto
// the entity owning the item path beneath it ("/X/{id}", or a composite key
// such as "/X/{owner}/{repo}"), when the two sit on different entities.
// Returns the entities the moves emptied, which are removed. Guide stage
// only: on the unified guide it would override guide.aontu.
function mergeCollectionPaths(
  guide: any,
  log?: any,
  recordRef?: (pathStr: string, methods: string[], collection: boolean) => string | null,
  distinct?: (sharePath: string, shareMethods: string[],
    itemPath: string, itemMethods: string[]) => boolean,
): string[] {
  const entities = guide.entity as Record<string, any>
  const emptied: string[] = []

  // Every route beneath a collection's literals, nearest first.
  const owners: Record<string, CollectionOwner[]> = {}

  for (const [ename, entity] of Object.entries(entities)) {
    for (const pathStr of Object.keys(entity.path ?? {})) {
      const m = guidePath(pathStr).match(/^((?:\/[^\/{}]+)+)\/\{[^}]+\}(\/.*)?$/)
      if (!m) continue
      const rest = (m[2] ?? '').split('/').filter(Boolean)
      const item = rest.every((seg: string) => /^\{[^}]+\}$/.test(seg))
      ;(owners[m[1]] = owners[m[1]] ?? []).push({ ename, depth: rest.length, route: pathStr, item })
    }
  }
  for (const candidates of Object.values(owners)) {
    candidates.sort((a: CollectionOwner, b: CollectionOwner) =>
      a.depth - b.depth || byCodePoint(a.ename, b.ename) || byCodePoint(a.route, b.route))
  }

  const methodsOf = (pathDesc: any): string[] => Object.values(pathDesc?.op ?? {})
    .map((op: any) => String(op?.method ?? '').toUpperCase())

  // The nearest item route owns the collection, one answering with the
  // collection's own record first. With no item route, a deeper route owns
  // it only on the record: a verb such as a token refresh returns the token,
  // while a sub-collection such as GitHub's plan accounts lists purchases.
  const ownerOf = (pathStr: string, methods: string[], candidates: CollectionOwner[]) => {
    const mine = recordRef?.(pathStr, methods, true) ?? null
    const same = (c: CollectionOwner) => null != mine &&
      mine === recordRef?.(c.route, methodsOf(entities[c.ename]?.path?.[c.route]), false)
    const items = candidates.filter((c) => c.item)
    return items.find(same) ?? items[0] ?? candidates.find(same)
  }

  // One owner for every entity's share of a collection path, so a list and
  // a create split between entities land together.
  const shares: Record<string, string[]> = {}
  for (const [ename, entity] of Object.entries(entities)) {
    for (const pathStr of Object.keys(entity.path ?? {})) {
      if (null != collectionRoot(pathStr)) {
        (shares[pathStr] = shares[pathStr] ?? []).push(ename)
      }
    }
  }
  const owned: Record<string, CollectionOwner | undefined> = {}
  for (const [pathStr, enames] of Object.entries(shares)) {
    const candidates = owners[collectionRoot(pathStr) as string]
    if (null != candidates) {
      owned[pathStr] = ownerOf(pathStr,
        enames.flatMap((ename: string) => methodsOf(entities[ename].path[pathStr])), candidates)
    }
  }

  // A share answering with its own record, unlike the owner's item's, stays.
  const apart = (ename: string, pathStr: string, owner: CollectionOwner) =>
    true === distinct?.(pathStr, methodsOf(entities[ename].path[pathStr]),
      owner.route, methodsOf(entities[owner.ename]?.path?.[owner.route]))

  const namedByRecord = (ename: string, pathStr: string) => {
    const ref = recordRef?.(pathStr, methodsOf(entities[ename].path[pathStr]), true)
    return null != ref && ename === cmpRefName(ref)
  }

  // An owner that reads nothing, holds only routes beneath the collection,
  // and extends the name a share's own record gives, or is extended by it,
  // takes that name.
  const absorbed: Record<string, string> = {}
  for (const pathStr of Object.keys(owned).sort(byCodePoint)) {
    const owner = owned[pathStr]
    if (null == owner || null != absorbed[owner.ename] ||
      Object.values(absorbed).includes(owner.ename)) continue
    const ename = shares[pathStr].slice().sort(byCodePoint).find((share: string) =>
      (owner.ename.startsWith(share + '_') || share.endsWith('_' + owner.ename)) &&
      namedByRecord(share, pathStr) &&
      !apart(share, pathStr, owner) &&
      onlyBeneath(entities[owner.ename], collectionRoot(pathStr) as string) &&
      !Object.values(entities[owner.ename].path).some((pd: any) =>
        methodsOf(pd).some((method: string) => READ_METHODS.includes(method))) &&
      false !== entities[owner.ename].active && false !== entities[share].active)
    if (null != ename && null == absorbed[ename]) {
      absorbed[owner.ename] = ename
    }
  }
  for (const [from, to] of Object.entries(absorbed)) {
    for (const pathStr of Object.keys(entities[from].path)) {
      movePath(entities[from], entities[to], pathStr)
    }
    delete entities[from]
    emptied.push(from)
    log?.debug?.({ point: 'merge-collection-absorb', from, to })
  }
  for (const [pathStr, owner] of Object.entries(owned)) {
    if (null != owner && null != absorbed[owner.ename]) {
      owned[pathStr] = { ...owner, ename: absorbed[owner.ename] }
    }
  }

  // Second pass: for each entity with a "/X" path, if X has an owner
  // elsewhere, move the path there.
  for (const [ename, entity] of Object.entries(entities)) {
    if (entity.path == null) continue
    const pathsToMove: [string, CollectionOwner][] = []

    for (const pathStr of Object.keys(entity.path)) {
      const owner = owned[pathStr]
      if (null != owner && owner.ename !== ename && !apart(ename, pathStr, owner)) {
        pathsToMove.push([pathStr, owner])
      }
    }

    for (const [pathStr, owner] of pathsToMove) {
      const targetEntity = entities[owner.ename]
      if (targetEntity == null) continue
      movePath(entity, targetEntity, pathStr)
      log?.debug?.({
        point: 'merge-collection-path',
        path: pathStr,
        from: ename,
        to: owner.ename,
      })
    }

    if (0 < pathsToMove.length && 0 === Object.keys(entity.path).length) {
      emptied.push(ename)
    }
  }

  for (const [pathStr, owner] of Object.entries(owned)) {
    if (null != owner && owner.item) {
      withdrawOwnCollectionAction(entities[owner.ename], owner.ename, pathStr)
    }
  }

  // With no path left it names nothing guide.aontu could switch back on.
  for (const ename of emptied) {
    delete entities[ename]
    log?.debug?.({ point: 'merge-collection-drop', entity: ename })
  }

  return emptied
}



// Names that fold together name one resource twice, as a schema (`UseCase`)
// and a path segment (`/usecases`) do. Each active member's paths move to the
// spelling with the most words, unless the two hold one operation on one
// path; casecollideTransform then reports the pair. Guide stage only.
function mergeFoldedEntities(guide: any, log?: any): string[] {
  const entities = guide.entity as Record<string, any>
  const groups: Record<string, string[]> = Object.create(null)
  for (const ename of Object.keys(entities).sort(byCodePoint)) {
    const entity = entities[ename]
    if (null != entity && 'object' === typeof entity && false !== entity.active) {
      (groups[foldName(ename)] = groups[foldName(ename)] ?? []).push(ename)
    }
  }

  const words = (ename: string) => ename.split('_').filter(Boolean).length
  const merged: string[] = []
  for (const fold of Object.keys(groups).sort(byCodePoint)) {
    const [to, ...rest] = groups[fold].slice()
      .sort((a, b) => words(b) - words(a) || byCodePoint(a, b))
    for (const from of rest) {
      if (opsMeet(entities[from], entities[to])) {
        continue
      }
      const paths = Object.keys(entities[from].path ?? {}).sort(byCodePoint)
      for (const pathStr of paths) {
        movePath(entities[from], entities[to], pathStr)
      }
      delete entities[from]
      merged.push(from)
      log?.info?.({
        point: 'entity-fold-merge', from, to, paths,
        note: `entity ${from} merged into ${to}: the names differ only in ` +
          `case or underscores, which PHP and case-insensitive file systems ` +
          `cannot tell apart.`
      })
    }
  }
  return merged
}


const WRITE_OPS = ['create', 'update', 'patch', 'remove']


// Entities are minimised: an entity whose one route writes to a literal
// straight beneath another entity's route is a command on that entity. The
// route joins it with the literal, spelled as written, as its action, and
// takes the parameter names that entity's route gives. A route `stays`
// keeps is an entity of its own. Guide stage only.
function mergeCommandEntities(
  guide: any,
  log?: any,
  stays?: (pathStr: string) => boolean,
): string[] {
  const entities = guide.entity as Record<string, any>
  const live = (ename: string) => null != entities[ename] && false !== entities[ename].active

  const commandPath = (ename: string): string | null => {
    const paths = live(ename) ? Object.keys(entities[ename].path ?? {}) : []
    const ops = 1 === paths.length ? Object.keys(entities[ename].path[paths[0]]?.op ?? {}) : []
    return 0 < ops.length && ops.every((opname) => WRITE_OPS.includes(opname)) ? paths[0] : null
  }

  const routeOf = (ename: string, key: string): string | undefined =>
    Object.keys(entities[ename]?.path ?? {}).sort(byCodePoint)
      .find((pathStr: string) => guidePath(pathStr) === key)

  const holding = (key: string) => Object.keys(entities).sort(byCodePoint)
    .filter((ename: string) => live(ename) && null != routeOf(ename, key))

  const reads = (ename: string, key: string) =>
    Object.keys(entities[ename].path[routeOf(ename, key) as string]?.op ?? {})
      .some((opname: string) => !WRITE_OPS.includes(opname))

  // Shallowest first, so a command beneath another joins where that one went.
  const depth = (ename: string) => guidePath(commandPath(ename) as string).split('/').length
  const order = Object.keys(entities).filter((ename: string) => null != commandPath(ename) &&
    true !== stays?.(commandPath(ename) as string))
    .sort((a: string, b: string) => depth(a) - depth(b) || byCodePoint(a, b))

  const merged: string[] = []
  for (const ename of order) {
    const pathStr = commandPath(ename)
    if (null == pathStr) continue
    const key = guidePath(pathStr)
    const at = key.lastIndexOf('/')
    const last = key.slice(at + 1)
    const action = snakify(last).replace(/[^a-zA-Z0-9_]/g, '')
    if (at <= 0 || /[{}]/.test(last) || '' === action) continue

    const parent = key.slice(0, at)
    const owners = holding(parent).filter((other: string) => other !== ename)
    const owner = owners.find((other: string) => reads(other, parent)) ?? owners[0]
    if (null == owner || holding(key).some((other: string) =>
      other !== ename && other !== owner && null == commandPath(other))) continue

    const names = entities[owner].path[routeOf(owner, parent) as string]?.rename?.param ?? {}
    const shared = new Set(guideParts(parent).map(paramOf).filter(Boolean))
    movePath(entities[ename], entities[owner], pathStr)
    const moved = entities[owner].path[pathStr]
    moved.rename = {
      ...(moved.rename ?? {}),
      param: Object.fromEntries([
        ...Object.entries(moved.rename?.param ?? {}).filter(([param]) => !shared.has(param)),
        ...Object.entries(names).map(([param, rename]: [string, any]) => [param, { ...rename }]),
      ]),
    }
    if (0 === Object.keys(activeActions(moved.action)).length) {
      moved.action = { ...(moved.action ?? {}), [action]: { why_action: ['ent', owner, 'command', ename] } }
    }
    delete entities[ename]
    merged.push(ename)
    log?.info?.({
      point: 'entity-command-merge', from: ename, to: owner, path: pathStr,
      note: `entity ${ename} merged into ${owner}: its one route writes to ` +
        `${last} beneath ${parent}, a command on ${owner} rather than an entity.`
    })
  }
  return merged
}


// The methods of a path and of the item path beneath it land on one entity:
// the one the path's GET lands on, else the item path's GET, else the one
// most of them land on, the method considered first deciding a tie. Where the
// target already holds a route, its actions stand and the others are switched
// off. Guide stage only.
function joinPathMethods(guide: any, log?: any, rank?: (method: string) => number): string[] {
  const entities = guide.entity as Record<string, any>
  const units: Record<string, { ename: string, pathStr: string, method: string }[]> = {}
  for (const ename of Object.keys(entities).sort(byCodePoint)) {
    if (false === entities[ename].active) continue
    for (const pathStr of Object.keys(entities[ename].path ?? {}).sort(byCodePoint)) {
      const unit = pathUnit(pathStr)
      for (const op of Object.values(entities[ename].path[pathStr].op ?? {}) as any[]) {
        (units[unit] = units[unit] ?? []).push({ ename, pathStr, method: String(op?.method ?? '').toUpperCase() })
      }
    }
  }

  const emptied: string[] = []
  for (const unit of Object.keys(units).sort(byCodePoint)) {
    const held = units[unit].filter((h) => null != entities[h.ename])
    const enames = [...new Set(held.map((h) => h.ename))]
    if (enames.length < 2) continue
    const gets = held.filter((h) => 'GET' === h.method).sort((a, b) => byCodePoint(a.pathStr, b.pathStr))
    const read = gets.find((h) => unit === pathUnit(h.pathStr, false)) ?? gets[0]
    const count = (ename: string) => held.filter((h) => h.ename === ename).length
    const first = (ename: string) => Math.min(...held.filter((h) => h.ename === ename)
      .map((h) => rank?.(h.method) ?? 0))
    const target = read?.ename ?? enames.slice().sort((a: string, b: string) =>
      count(b) - count(a) || first(a) - first(b) || byCodePoint(a, b))[0]

    for (const ename of enames.filter((name: string) => name !== target)) {
      const paths = [...new Set(held.filter((h) => h.ename === ename).map((h) => h.pathStr))]
      for (const pathStr of paths) {
        joinPath(entities[ename], entities[target], pathStr)
        withdrawNamedAction(entities[target], target, pathStr)
        const joined = entities[target].path[pathStr]
        joined.why_path = [...(joined.why_path ?? []),
          'path-methods=' + target + '/' + (null == read ? 'majority' : 'GET')]
      }
      if (0 === Object.keys(entities[ename].path ?? {}).length) {
        delete entities[ename]
        emptied.push(ename)
      }
      log?.info?.({
        point: 'path-methods-join', unit, from: ename, to: target, paths,
        note: `methods of ${unit} landed on ${ename} and ${target}; they join ${target}` +
          (null == read ? ', which most of them land on.' : ', which its GET lands on.'),
      })
    }
  }
  return emptied
}


// Same-named collections that share no record become entities named for the
// literal before each: `/networking/spaces` is `networking_space`. A version
// or the entity's own name there adds nothing, and a key adds only as noted
// below. A collection has an item route or a plural literal, and its record is
// its item route's, else its own. Guide stage only.
function separateNamespaces(
  guide: any,
  log?: any,
  recordRef?: (pathStr: string, methods: string[], collection: boolean) => string | null,
  isVersion?: (part: string) => boolean,
  recordName?: (ref: string) => string,
): { added: string[], emptied: string[] } {
  const entities = guide.entity as Record<string, any>
  const added: string[] = []
  const emptied: string[] = []
  const methodsOf = (pathDesc: any): string[] => Object.values(pathDesc?.op ?? {})
    .map((op: any) => String(op?.method ?? '').toUpperCase())
  const plural = (part: string) => depluralize(snakify(part)) !== snakify(part)

  for (const ename of Object.keys(entities).sort(byCodePoint)) {
    const entity = entities[ename]
    if (null == entity || false === entity.active) continue

    const under: Record<string, string> = {}
    const routes: Record<string, { pathStr: string, item: boolean }[]> = {}
    const many: Record<string, boolean> = {}
    const literal: Record<string, string | null> = {}
    const keyed: Record<string, string | null> = {}
    const spaceOf = (part?: string): string | null => {
      const ns = null == part || isParam(part) || true === isVersion?.(part) ? '' : literalName(part)
      return '' === ns || ename === ns ? null : ns
    }
    for (const pathStr of Object.keys(entity.path ?? {}).sort(byCodePoint)) {
      const parts = guideParts(pathStr)
      let at = parts.length - 1
      while (0 <= at && (isParam(parts[at]) || literalName(parts[at]) !== ename)) at--
      if (at < 0) continue
      const key = '/' + parts.slice(0, at + 1)
        .map((part: string) => isParam(part) ? '{}' : true === isVersion?.(part) ? 'v' : part).join('/')
      under[pathStr] = key
      many[key] = plural(parts[at])
      const rest = parts.slice(at + 1)
      if (0 === rest.length || (1 === rest.length && isParam(rest[0]))) {
        (routes[key] = routes[key] ?? []).push({ pathStr, item: 1 === rest.length })
      }
      let before = at - 1
      while (0 <= before && isParam(parts[before])) before--
      literal[key] = spaceOf(parts[at - 1])
      keyed[key] = spaceOf(parts[before])
    }

    const keys = Object.keys(routes).filter((key: string) =>
      many[key] || routes[key].some((route) => route.item)).sort(byCodePoint)
    if (keys.length < 2) continue

    const recordOf = (key: string): string | null => {
      const ordered = routes[key].slice().sort((a, b) =>
        Number(b.item) - Number(a.item) || byCodePoint(a.pathStr, b.pathStr))
      for (const { pathStr, item } of ordered) {
        const ref = recordRef?.(pathStr, methodsOf(entity.path[pathStr]), !item) ?? null
        if (null != ref) return ref
      }
      return null
    }
    const groups: Record<string, string[]> = {}
    for (const key of keys) {
      const id = recordOf(key) ?? '\t' + key
      ;(groups[id] = groups[id] ?? []).push(key)
    }
    if (Object.keys(groups).length < 2) continue

    const nameOf = (members: string[], space: Record<string, string | null>) => {
      const spaces = [...new Set(members.map((key: string) => space[key]))]
      return 1 === spaces.length && null != spaces[0] ?
        prefixLeadingDigit(spaces[0] + '_' + ename) : ename
    }
    const ids = Object.keys(groups)
    const plain: Record<string, string> = {}
    ids.forEach((id: string) => (plain[id] = nameOf(groups[id], literal)))
    const named: Record<string, string> = {}
    const byKey: Record<string, boolean> = {}
    for (const id of ids) {
      // Where another group's name meets its own, a named record that is not
      // the entity's own takes the literal before its key.
      const meets = ids.some((other: string) => other !== id && plain[other] === plain[id])
      const name = meets && !id.startsWith('\t') && ename !== recordName?.(id) ?
        nameOf(groups[id], keyed) : plain[id]
      for (const key of groups[id]) {
        named[key] = name
        byKey[key] = name !== plain[id]
      }
    }
    if (new Set(keys.map((key: string) => named[key])).size < 2) continue

    for (const key of keys) {
      const name = named[key]
      if (name === ename || false === entities[name]?.active) continue
      if (null == entities[name]) {
        entities[name] = { name, orig: entity.orig, path: {} }
        added.push(name)
      }
      const paths = Object.keys(under).filter((pathStr: string) => under[pathStr] === key)
      for (const pathStr of paths) {
        movePath(entity, entities[name], pathStr)
        withdrawNamedAction(entities[name], name, pathStr)
        const moved = entities[name].path[pathStr]
        moved.why_path = [...(moved.why_path ?? []), 'namespace-collection=' + name]
      }
      log?.info?.({
        point: 'namespace-collection', from: ename, to: name, collection: key, paths,
        note: `collections of ${ename} share no record; ${key} is ${name}, ` +
          `named for the literal before ${byKey[key] ? 'its key' : 'it'}.`,
      })
    }
    if (0 === Object.keys(entity.path ?? {}).length) {
      delete entities[ename]
      emptied.push(ename)
    }
  }
  return { added, emptied }
}


// A path's parts that are no parameter.
function pathLiterals(pathStr: string): string[] {
  return selectorParts(pathStr).filter((part: string) => !isParam(part))
}


// The action some literals of a path name.
function literalsAction(lits: string[]): string {
  return lits
    .map((lit: string) => snakify(lit.replace(/\.?\{[^}]*\}/g, '').replace(/\./g, '_'))
      .replace(/[^a-zA-Z0-9_]/g, ''))
    .filter((word: string) => '' !== word).join('_')
}


// The words after a noun's dot that say what an operation does itself.
const OWN_WORDS: Record<string, string[]> = {
  create: ['create', 'add'],
  list: ['list', 'search', 'find', 'query', 'get'],
  load: ['get', 'info', 'find', 'query', 'search', 'list'],
  patch: ['update', 'edit', 'set', 'put'],
  remove: ['delete', 'remove'],
  update: ['update', 'edit', 'set', 'put'],
}


// The noun and the words after it in a path's last literal: files and
// remote_add, of /files.remote.add. A class name, as org.Widget, has none.
function dottedName(pathStr: string): { noun: string, words: string[] } | null {
  const [noun, ...rest] = (pathLiterals(pathStr).pop() ?? '').split('.')
  const last = rest[rest.length - 1] ?? ''
  return '' === noun || !/^[a-z][A-Za-z0-9_]*$/.test(last) ? null :
    { noun, words: rest.map((word: string) => snakify(word)) }
}


// How plainly a dotted name says what the operation does: the index of its
// one word in the operation's own, or their number.
function ownWord(pathStr: string, opname: string): number {
  const own = OWN_WORDS[opname] ?? []
  const words = dottedName(pathStr)?.words ?? []
  const at = 1 === words.length ? own.indexOf(words[0]) : -1
  return at < 0 ? own.length : at
}


// Dotted names on one noun are methods where one is a verb, as /files.delete
// is: each is an action but an operation's own, as /files.list of a list, or
// the shortest name would be the plain create that deletes.
function nameDottedMethods(entity: any, ename: string, isVerb: (word: string) => boolean): string[] {
  const nouns: Record<string, string[]> = Object.create(null)
  for (const pathStr of Object.keys(entity.path ?? {}).sort(byCodePoint)) {
    const noun = dottedName(pathStr)?.noun
    if (null != noun) (nouns[noun] = nouns[noun] ?? []).push(pathStr)
  }
  const named: string[] = []
  for (const noun of Object.keys(nouns).sort(byCodePoint)) {
    const paths = nouns[noun]
    const own = (pathStr: string) => Object.keys(entity.path[pathStr].op ?? {})
      .some((opname: string) => ownWord(pathStr, opname) < (OWN_WORDS[opname] ?? []).length)
    if (!paths.some((pathStr) => own(pathStr) || isVerb(dottedName(pathStr)?.words.pop() ?? ''))) {
      continue
    }
    for (const pathStr of paths) {
      const gpath = entity.path[pathStr]
      if (own(pathStr) || 0 < Object.keys(activeActions(gpath.action)).length) continue
      const action = literalsAction(pathLiterals(pathStr).slice(-1))
      gpath.action = { ...(gpath.action ?? {}), [action]: { why_action: ['ent', ename, 'dotted-method', noun] } }
      named.push(pathStr)
    }
  }
  return named
}


// Points of one operation that share a selector reach only the first, so each
// path beyond the plainest (a current route before a deprecated one, then one
// whose last literal names the entity, then a dotted one that names the
// operation, then fewest literals) takes the literals that set it apart as its
// action. Variants of one path in its query string or fragment stay as they are.
function separateSharedPoints(
  guide: any, def: any, isVerb: (word: string) => boolean, log?: any,
): string[] {
  const separated: string[] = []

  for (const ename of Object.keys(guide.entity ?? {}).sort(byCodePoint)) {
    const entity = guide.entity[ename]
    if (false === entity.active) continue
    separated.push(...nameDottedMethods(entity, ename, isVerb))
    const deprecated = (pathStr: string, opname: string) => true === def?.paths?.[pathStr]?.[
      String(entity.path[pathStr]?.op?.[opname]?.method ?? '').toLowerCase()]?.deprecated
    const names = (key: string) => depluralize(snakify(pathLiterals(key).pop() ?? '')) === ename ? 0 : 1
    const plainest = (a: string, b: string, opname = '') => names(a) - names(b) ||
      ownWord(a, opname) - ownWord(b, opname) ||
      pathLiterals(a).length - pathLiterals(b).length || a.length - b.length || byCodePoint(a, b)

    const points: { pathStr: string, opname: string, key: string }[] = []
    for (const pathStr of Object.keys(entity.path ?? {}).sort(byCodePoint)) {
      const gpath = entity.path[pathStr]
      const renames = gpath.rename?.param ?? {}
      const params = guideParts(pathStr).filter(isParam).map(paramOf)
        .map((param: string) => canonize(renames[param]?.target ?? param))
      for (const opname of Object.keys(gpath.op ?? {}).sort(byCodePoint)) {
        const method = String(gpath.op[opname]?.method ?? '').toLowerCase()
        const exist = [...params, ...requiredArgs(def, pathStr, method)].sort(byCodePoint)
        points.push({ pathStr, opname, key: opname + '\t' + exist.join(',') })
      }
    }

    separated.push(...separateDeprecatedTwins(entity, ename, points, deprecated, plainest, log))

    const groups: Record<string, string[]> = {}
    const reserved: Record<string, Set<string>> = {}
    for (const { pathStr, key } of points) {
      const actions = Object.keys(activeActions(entity.path[pathStr].action))
      if (0 < actions.length) {
        actions.forEach((action: string) => (reserved[key] = reserved[key] ?? new Set()).add(action))
      }
      else {
        (groups[key] = groups[key] ?? []).push(pathStr)
      }
    }

    for (const key of Object.keys(groups).sort(byCodePoint)) {
      const paths = groups[key].filter((pathStr: string) =>
        0 === Object.keys(activeActions(entity.path[pathStr]?.action)).length)
      const opname = key.slice(0, key.indexOf('\t'))
      const routes: Record<string, string[]> = Object.create(null)
      for (const pathStr of paths) {
        const sel = selectorPath(pathStr)
        routes[sel] = [...(routes[sel] ?? []), pathStr]
      }
      const old = Object.fromEntries(Object.keys(routes).map((sel: string) =>
        [sel, routes[sel].every((pathStr: string) => deprecated(pathStr, opname)) ? 1 : 0]))
      const keys = Object.keys(routes).sort((a: string, b: string) =>
        old[a] - old[b] || plainest(a, b, opname))
      if (keys.length < 2) continue
      const plain = keys[0]
      const plainLits = new Set(pathLiterals(plain))
      const taken = new Set<string>(reserved[key] ?? [])
      for (const other of keys.slice(1)) {
        let action = literalsAction(pathLiterals(other).filter((lit: string) => !plainLits.has(lit)))
        if ('' === action || taken.has(action)) action = literalsAction(pathLiterals(other))
        if ('' === action || taken.has(action)) continue
        taken.add(action)
        for (const pathStr of routes[other]) {
          entity.path[pathStr].action = {
            ...(entity.path[pathStr].action ?? {}),
            [action]: { why_action: ['ent', ename, 'shared-selector', plain] },
          }
          separated.push(pathStr)
        }
      }
      log?.info?.({
        point: 'shared-selector-actions', entity: ename, plain, paths,
        note: `points of ${ename} shared a selector; each path beyond ${plain} ` +
          'takes the literals that set it apart as its action.'
      })
    }
  }
  return separated
}


// A deprecated route whose points share their operation, arguments and action
// with a current route's takes the literals that set it apart from the
// plainest current route, joined to each of its actions, and its own actions
// are switched off. Neither or both deprecated, the select step names them.
function separateDeprecatedTwins(
  entity: any,
  ename: string,
  points: { pathStr: string, opname: string, key: string }[],
  deprecated: (pathStr: string, opname: string) => boolean,
  plainest: (a: string, b: string) => number,
  log?: any,
): string[] {
  const separated: string[] = []
  const selected = (pathStr: string) =>
    Object.keys(activeActions(entity.path[pathStr]?.action)).sort(byCodePoint)
  const clashes: Record<string, { pathStr: string, opname: string, key: string }[]> = {}
  for (const point of points) {
    const action = selected(point.pathStr)[0]
    if (null != action) {
      (clashes[point.key + '\t' + action] = clashes[point.key + '\t' + action] ?? []).push(point)
    }
  }
  for (const clash of Object.keys(clashes).sort(byCodePoint)) {
    const members = clashes[clash]
    const current = members.filter((m) => !deprecated(m.pathStr, m.opname))
    const twins = members.filter((m) => deprecated(m.pathStr, m.opname) && !separated.includes(m.pathStr))
    if (0 === current.length || 0 === twins.length) continue
    const plain = [...new Set(current.map((m) => selectorPath(m.pathStr)))].sort(plainest)[0]
    const plainLits = new Set(pathLiterals(plain))
    const taken = new Set<string>(points.filter((p) => p.key === members[0].key)
      .flatMap((p) => selected(p.pathStr)))
    const moved: string[] = []
    for (const pathStr of [...new Set(twins.map((m) => m.pathStr))]) {
      const namespace = literalsAction(pathLiterals(pathStr).filter((lit: string) => !plainLits.has(lit)))
      const actions = selected(pathStr)
      const joined = actions.map((action: string) => namespace + '_' + action)
      if ('' === namespace || joined.some((action: string) => taken.has(action))) continue
      const gpath = entity.path[pathStr]
      gpath.action = { ...gpath.action }
      actions.forEach((action: string, i: number) => {
        gpath.action[action] = { ...gpath.action[action], active: false, why_inactive: 'deprecated-twin' }
        gpath.action[joined[i]] = { why_action: ['ent', ename, 'deprecated-twin', plain] }
        taken.add(joined[i])
      })
      moved.push(pathStr)
    }
    if (0 < moved.length) {
      separated.push(...moved)
      log?.info?.({
        point: 'deprecated-twin-actions', entity: ename, plain, paths: moved,
        note: `deprecated routes of ${ename} shared a selector with ${plain}; each takes ` +
          'the literals that set it apart joined to its action.'
      })
    }
  }
  return separated
}


// The names of the query, header and cookie arguments an operation requires.
function requiredArgs(def: any, pathStr: string, method: string): string[] {
  const pathItem = def?.paths?.[pathStr] ?? {}
  return routeParams(pathItem, pathItem[method])
    .filter((param: any) => true === param?.required && 'path' !== param?.in &&
      'body' !== param?.in && 'formData' !== param?.in && 'string' === typeof param?.name)
    .map((param: any) => canonize(param.name))
}


function opsMeet(entity: any, target: any): boolean {
  return Object.keys(entity?.path ?? {}).some((pathStr: string) =>
    Object.keys(entity.path[pathStr]?.op ?? {}).some((opname: string) =>
      null != target?.path?.[pathStr]?.op?.[opname]))
}


// Move one path onto the target entity, keeping what the target already has.
function movePath(entity: any, targetEntity: any, pathStr: string) {
  targetEntity.path = targetEntity.path ?? {}
  const srcPath = entity.path[pathStr]
  const tgtPath = targetEntity.path[pathStr]
  if (tgtPath == null) {
    targetEntity.path[pathStr] = srcPath
  }
  else {
    if (srcPath?.op) {
      tgtPath.op = tgtPath.op ?? {}
      for (const opname of Object.keys(srcPath.op)) {
        if (tgtPath.op[opname] == null) {
          tgtPath.op[opname] = srcPath.op[opname]
        }
      }
    }
    if (srcPath?.action) {
      tgtPath.action = tgtPath.action ?? {}
      for (const aname of Object.keys(srcPath.action)) {
        if (tgtPath.action[aname] == null) {
          tgtPath.action[aname] = srcPath.action[aname]
        }
      }
    }
    if (srcPath?.rename?.param) {
      tgtPath.rename = tgtPath.rename ?? {}
      tgtPath.rename.param = tgtPath.rename.param ?? {}
      for (const p of Object.keys(srcPath.rename.param)) {
        if (tgtPath.rename.param[p] == null) {
          tgtPath.rename.param[p] = srcPath.rename.param[p]
        }
      }
    }
  }
  delete entity.path[pathStr]
}


// A path, or the collection path its item route ends beneath, with each
// parameter written `{}`: the methods of one unit land on one entity.
function pathUnit(pathStr: string, item: boolean = true): string {
  const key = pathStr.replace(/\{[^}]*\}/g, '{}')
  const m = item ? key.match(/^(.*[^}\/])\/\{\}$/) : null
  return null == m ? key : m[1]
}


// Join one path's methods to the target. A route the target already holds
// keeps its actions; those it lacks arrive switched off.
function joinPath(entity: any, targetEntity: any, pathStr: string) {
  const held = targetEntity.path?.[pathStr]
  if (null == held) {
    movePath(entity, targetEntity, pathStr)
    return
  }
  const src = entity.path[pathStr]
  held.op = held.op ?? {}
  for (const opname of Object.keys(src.op ?? {}).sort(byCodePoint)) {
    const op = src.op[opname]
    const key = null == held.op[opname] ? opname : String(op?.method ?? '').toLowerCase()
    if (null == held.op[key]) {
      held.op[key] = key === opname ? op : { ...op, op: guideOpName(opname, op) }
    }
  }
  for (const [param, rename] of Object.entries(src.rename?.param ?? {})) {
    held.rename = held.rename ?? {}
    held.rename.param = held.rename.param ?? {}
    held.rename.param[param] = held.rename.param[param] ?? rename
  }
  for (const [action, desc] of Object.entries(src.action ?? {}) as [string, any][]) {
    held.action = held.action ?? {}
    held.action[action] = held.action[action] ??
      (false === desc?.active ? desc : { ...desc, active: false, why_inactive: 'same-path' })
  }
  delete entity.path[pathStr]
}


// A route that lands on an entity and carries an action named for it is that
// entity's own collection, so the action is switched off.
function withdrawNamedAction(entity: any, ename: string, pathStr: string) {
  const pathDesc = entity?.path?.[pathStr]
  if (null == pathDesc?.action?.[ename] || false === pathDesc.action[ename].active) {
    return
  }
  pathDesc.action[ename] = {
    ...pathDesc.action[ename], active: false, why_inactive: 'own-collection',
  }
  pathDesc.why_path = [...(pathDesc.why_path ?? []), 'own-collection=' + ename]
}


function onlyBeneath(entity: any, root: string): boolean {
  return Object.keys(entity?.path ?? {}).map(guidePath).every((pathStr: string) =>
    root === pathStr || pathStr.startsWith(root + '/'))
}


// A collection literal that is also a verb word, as `/api/upload` over
// `/api/upload/{upload_id}`, was read as an action named for the entity it
// keys; it is that entity's collection, so the action is switched off.
function withdrawOwnCollectionAction(entity: any, ename: string, pathStr: string) {
  const pathDesc = entity?.path?.[pathStr]
  const last = guidePath(pathStr).split('/').pop() as string
  if (null == pathDesc?.action?.[ename] || canonize(last) !== ename) {
    return
  }
  pathDesc.action[ename] = {
    ...pathDesc.action[ename], active: false, why_inactive: 'own-collection',
  }
  pathDesc.why_path = [...(pathDesc.why_path ?? []), 'own-collection=' + ename]
}


// A path of literals only, less any trailing slash, is a collection path.
function collectionRoot(pathStr: string): string | null {
  const key = guidePath(pathStr)
  return /^(?:\/[^\/{}]+)+$/.test(key) ? key : null
}


function resolvePathList(guideEntity: GuideEntity, def: { paths: Record<string, any> }) {
  const paths$: PathDesc[] = []

  each(guideEntity.path, (guidePath: GuidePath, orig: string) => {
    // Path-level opt-out (see the entity-level note above).
    if (!guideActive(guidePath)) {
      return
    }

    const rename = guidePath.rename ?? {}

    const segments: PathSegment[] = orig
      .split('/')
      .filter(p => '' != p)
      .map(p => {
        if ('{' !== p[0] || '}' !== p[p.length - 1]) {
          return { lit: nameLitParams(p, rename.param) }
        }
        const raw = p.slice(1, -1)
        if ('' === raw || raw.includes('{') || raw.includes('}')) {
          return { lit: nameLitParams(p, rename.param) }
        }
        // Renames map the spec's parameter name to the model's. Applied
        // here, on the NAME, rather than by rewriting a braced string.
        const renamed = (rename.param as any)?.[raw]
        return { var: null == renamed ? raw : String(renamed) }
      })

    const pathdesc: PathDesc = {
      orig,
      segments,
      rename,
      method: '', // operation collectOps will copy and assign per op
      op: guidePath.op,
      action: activeActions(guidePath.action),
      def: def.paths[orig],
    }

    paths$.push(pathdesc)
  })

    ; (guideEntity as any).paths$ = paths$

  return paths$
}


// The runtimes fill a literal's placeholders by their parameters' model names.
function nameLitParams(lit: string, renames?: Record<string, any>): string {
  return lit.replace(/\{([^{}]+)\}/g, (placeholder: string, wire: string) => {
    const name = paramName(wire, renames)
    return '' === name ? placeholder : '{' + name + '}'
  })
}


// Root-field equivalent of resolvePathList for GraphQL guides. A root field
// has no path to split, so `segments` stays empty (GraphQL points address the
// single endpoint and carry their operation document instead) and `def` is
// the normalised root-field descriptor rather than a path item.
function resolveFieldList(guideEntity: GuideEntity, def: any) {
  const paths$: PathDesc[] = []

  each((guideEntity as any).field, (guideField: GuidePath, orig: string) => {
    if (!guideActive(guideField)) {
      return
    }

    // The root field lives under query or mutation depending on the op type
    // the guide recorded.
    const optype = Object.values(guideField.op ?? {})
      .map((o: any) => o.optype)
      .find((t: any) => null != t) ?? 'query'

    const fielddef = 'mutation' === optype ?
      def.mutation?.[orig] : def.query?.[orig]

    // The guide expresses GraphQL renames as `rename: arg:` (root fields
    // have arguments, not path params), while the model's arg machinery
    // reads `rename.param`. Translate so a user override actually applies.
    const grename: any = guideField.rename ?? {}
    const rename: any = null != grename.arg ?
      { ...grename, param: { ...(grename.param ?? {}), ...grename.arg } } :
      grename

    const pathdesc: PathDesc = {
      orig,
      segments: [],
      rename,
      method: '', // operation collectOps will copy and assign per op
      op: guideField.op,
      def: fielddef,
    }

    paths$.push(pathdesc)
  })

    ; (guideEntity as any).paths$ = paths$

  return paths$
}



export {
  resolvePathList,
  entityTransform,
  mergeCollectionPaths,
  mergeFoldedEntities,
  mergeCommandEntities,
  joinPathMethods,
  separateNamespaces,
  separateSharedPoints,
  pathLiterals,
  literalsAction,
}
