/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import { guidedDef, guideOps, operationFacts, operationIndex } from './resolved'
import { asciiLower } from './transform/top'


type Credential = 'required' | 'optional' | 'none' | 'unspecified'

type CredentialCounts = Record<Credential, number>


function isObject(v: any): boolean {
  return null != v && 'object' === typeof v && !Array.isArray(v)
}


function namesScheme(req: any): boolean {
  return isObject(req) && 0 < Object.keys(req).length
}


function credential(security: any, declared: boolean): Credential {
  if (!declared) return 'none'
  if (!Array.isArray(security)) return 'unspecified'
  if (0 === security.length) return 'none'
  return security.every(namesScheme) ? 'required' : 'optional'
}


// A GraphQL schema cannot say, so only a list of the guide's settles it, or a
// build option that makes the API public.
function graphqlCredential(auth: any, security?: any): Credential {
  return null != security ? credential(security, true) :
    false === auth ? 'none' : 'unspecified'
}


function correctsSecurity(op: any): boolean {
  return op?.contract?.security !== undefined
}


// The security list a point is called under: its guide op's, else the
// definition's, as `guidedDef` gives it.
function pointSecurity(def: any, guideOp: any, point: { m: string, o: string }): any {
  return correctsSecurity(guideOp) ? guideOp.contract.security : operationFacts(def, point)?.security
}


// The header each apiKey scheme sends its key in, in lower case, and that
// scheme: of the schemes a list names, else of every scheme the model describes.
function credentialHeaders(schemes: any, security: any): Map<string, string> {
  const described = isObject(schemes) ? schemes : {}
  const names = Array.isArray(security) ?
    security.filter(isObject).flatMap((req: any) => Object.keys(req)) : Object.keys(described)
  const headers = new Map<string, string>()
  for (const name of [...new Set(names)].sort()) {
    const scheme = Object.prototype.hasOwnProperty.call(described, name) ? described[name] : null
    if (isObject(scheme) && 'apikey' === lowerText(scheme.type) &&
      'header' === lowerText(scheme.in) && 'string' === typeof scheme.name) {
      const header = asciiLower(scheme.name)
      if (!headers.has(header)) {
        headers.set(header, name)
      }
    }
  }
  return headers
}


function lowerText(value: any): string | undefined {
  return 'string' === typeof value ? asciiLower(value) : undefined
}


function routeSecurity(guide: any, method: string, path: string, security: any,
  graphql = false): any {
  const corrections = guideOps(guide, method, path, graphql, correctsSecurity)
  return 1 === corrections.length ? corrections[0].contract.security : security
}


function credentialCounts(def: any, guide: any, declared: boolean, auth: any): CredentialCounts {
  const counts: CredentialCounts = { required: 0, optional: 0, none: 0, unspecified: 0 }
  for (const [id, facts] of Object.entries(operationIndex(guidedDef(def, guide)))) {
    const space = id.indexOf(' ')
    const graphql = 'graphql' === facts.protocol
    const security =
      routeSecurity(guide, id.slice(0, space), id.slice(space + 1), facts.security, graphql)
    counts[graphql ? graphqlCredential(auth, security) : credential(security, declared)]++
  }
  return counts
}


export type {
  Credential,
  CredentialCounts,
}

export {
  credential,
  credentialCounts,
  credentialHeaders,
  correctsSecurity,
  graphqlCredential,
  pointSecurity,
  routeSecurity,
}
