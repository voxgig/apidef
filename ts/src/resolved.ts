/* Copyright (c) 2024-2026 Voxgig Ltd, MIT License */

// See docs/design/resolved-spec-capability.md

import { routeParams } from './utility'

// An operation needs its argument types, including recursive input objects.
// Output types are represented by the field and generated invocation selection;
// copying the entire connected output graph per operation is quadratic in API size.
function graphqlInputTypes(field: any, types: any): any {
  const out: any = {}
  function visit(name: string) {
    if (!types[name] || Object.prototype.hasOwnProperty.call(out, name)) return
    const type = types[name]
    out[name] = type
    if (type.kind === 'INPUT_OBJECT') {
      for (const child of Object.values(type.fields || {}) as any[]) visit(child.type)
    }
  }
  for (const arg of field.args || []) visit(arg.type)
  return out
}


const METHODS = [
  'get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'
]


type OperationFacts = {
  protocol: 'http' | 'graphql'
  [key: string]: any
}


type OperationSelector = { entity: string, op: string }

type ResolvedSpec = {
  version: 1
  kind: string

  // The PARSED definition, not the bytes on disk: path keys are normalised
  // during parse, so a consumer reading the file itself would miss lookups.
  def: any

  operation(method: string, path: string, selector?: OperationSelector): OperationFacts | undefined
}


function operationFacts(def: any, point: { m: string, o: string }): OperationFacts | undefined {
  const path = def?.paths?.[point.o]
  const method = path?.[String(point.m).toLowerCase()]
  const graphql = def?.query?.[point.o] || def?.mutation?.[point.o]

  if (!method && !graphql) return undefined

  const facts: any = { protocol: graphql ? 'graphql' : 'http' }

  if (graphql) {
    facts.field = graphql
    facts.types = graphqlInputTypes(graphql, def.types || {})
    facts.typesScope = 'inputs'
    return facts
  }

  for (const key of ['operationId', 'requestBody', 'responses', 'consumes', 'produces']) {
    if (undefined !== method[key]) facts[key] = method[key]
  }

  // A path item may declare parameters shared by every operation under it;
  // the operation's own declaration of one replaces it.
  facts.parameters = routeParams(path, method)

  facts.security = method.security ?? def.security
  facts.securitySource = method.security !== undefined ? 'operation' :
    def.security !== undefined ? 'definition' : 'unspecified'

  // swagger2 names this `securityDefinitions`.
  facts.securitySchemes = def.components?.securitySchemes ?? def.securityDefinitions

  facts.consumes ??= def.consumes
  facts.produces ??= def.produces

  return facts
}


// Every described operation, keyed 'METHOD path' as `point.co.id` is.
function operationIndex(def: any): { [id: string]: OperationFacts } {
  const out: { [id: string]: OperationFacts } = {}

  for (const path of Object.keys(def?.paths || {})) {
    for (const method of METHODS) {
      if (null == def.paths[path]?.[method]) continue
      const facts = operationFacts(def, { m: method, o: path })
      if (facts) out[method.toUpperCase() + ' ' + path] = facts
    }
  }

  for (const kind of ['query', 'mutation']) {
    for (const field of Object.keys(def?.[kind] || {})) {
      const facts = operationFacts(def, { m: 'POST', o: field })
      if (facts) out['POST ' + field] = facts
    }
  }

  return out
}


function guideOps(guide: any, method: string, path: string, graphql: boolean,
  holds: (op: any) => boolean, selector?: OperationSelector): any[] {
  const matches: any[] = []
  for (const [entityName, entity] of Object.entries(guide?.entity || {}) as any) {
    if (selector && selector.entity !== entityName) continue
    const ops = entity[graphql ? 'field' : 'path']?.[path]?.op || {}
    for (const [opName, op] of Object.entries(ops) as any) {
      if (selector && selector.op !== opName) continue
      if (op.method && op.method.toUpperCase() !== method.toUpperCase()) continue
      if (holds(op)) matches.push(op)
    }
  }
  return matches
}


function operationGuide(guide: any, method: string, path: string, graphql: boolean,
  selector?: OperationSelector): any {
  const matches = guideOps(guide, method, path, graphql,
    (op) => op.contract !== undefined || op.live !== undefined, selector)
  if (matches.length > 1) {
    throw new Error('Ambiguous operation guide for ' + method + ' ' + path + '; select entity and op')
  }
  return matches[0]
}

function makeResolved(kind: string, def: any, guide: () => any = () => undefined): ResolvedSpec {
  return {
    version: 1,
    kind,
    def,
    operation: (method: string, path: string, selector?: OperationSelector) => {
      const facts = operationFacts(def, { m: method, o: path })
      if (!facts) return undefined
      const op = operationGuide(guide(), method, path, facts.protocol === 'graphql', selector)
      for (const key of ['requestBody', 'responses', 'parameters', 'security']) {
        if (op?.contract?.[key] !== undefined) {
          facts[key] = op.contract[key]
          ;(facts.factSources ??= {})[key] = 'guide'
        }
      }
      if (op?.live !== undefined) facts.live = op.live
      return facts
    },
  }
}


// Tolerates a missing context: apidef also runs outside a model build.
function publishResolved(ctx: any, kind: string, def: any, guide?: () => any): ResolvedSpec {
  const resolved = makeResolved(kind, def, guide)
  if (null != ctx && 'object' === typeof ctx) {
    ctx.state = ctx.state || {}
    ctx.state.apidef = { ...(ctx.state.apidef || {}), resolved }
  }
  return resolved
}


function resolvedSpec(carrier: any): ResolvedSpec | undefined {
  if (null == carrier || 'object' !== typeof carrier) return undefined
  return carrier.resolved ?? carrier.ctx?.resolved ?? carrier.state?.apidef?.resolved ??
    carrier.ctx?.state?.apidef?.resolved ??
    carrier.apidef?.resolved ??
    undefined
}


export type {
  OperationSelector,
  OperationFacts,
  ResolvedSpec,
}

export {
  METHODS,
  guideOps,
  operationFacts,
  operationIndex,
  makeResolved,
  publishResolved,
  resolvedSpec,
}
