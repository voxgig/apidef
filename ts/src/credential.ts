/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import { guideOps, operationIndex } from './resolved'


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


// A GraphQL schema cannot say, so only a build option that makes the API
// public settles it.
function graphqlCredential(auth: any): Credential {
  return false === auth ? 'none' : 'unspecified'
}


function correctsSecurity(op: any): boolean {
  return op?.contract?.security !== undefined
}


function routeSecurity(guide: any, method: string, path: string, security: any): any {
  const corrections = guideOps(guide, method, path, false, correctsSecurity)
  return 1 === corrections.length ? corrections[0].contract.security : security
}


function credentialCounts(def: any, guide: any, declared: boolean, auth: any): CredentialCounts {
  const counts: CredentialCounts = { required: 0, optional: 0, none: 0, unspecified: 0 }
  for (const [id, facts] of Object.entries(operationIndex(def))) {
    const space = id.indexOf(' ')
    counts['graphql' === facts.protocol ? graphqlCredential(auth) :
      credential(routeSecurity(guide, id.slice(0, space), id.slice(space + 1), facts.security),
        declared)]++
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
  correctsSecurity,
  graphqlCredential,
  routeSecurity,
}
