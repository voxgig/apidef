/* Copyright (c) 2024-2025 Voxgig, MIT License */


import type { MethodName } from './types'
import type { Credential } from './credential'


type OpName = 'load' | 'list' | 'create' | 'update' | 'remove' | 'patch' | 'head' | 'options'


type ArgKind = 'param' | 'query' | 'header' | 'cookie'


// jostraca's `names()` helper sticks several stylised forms of the project
// name onto an object: `name`, `Name`, `NAME`, plus snake/dash variants.
// Templates that reach for any of these expect the cluster to be present.
type NamesCluster = {
  name: string
  Name: string
  NAME: string
}


// Top-level unified API model produced by apidef + voxgig-model. Templates
// access the kit through `model.main.kit.<thing>`. The `info`, `config`,
// `feature`, and `target` kits remain `any` for now because their shapes are
// less stable than entity/flow — Phase 2 of the refactor types them.
type Model = NamesCluster & {
  origin?: string
  def?: string

  const: NamesCluster & {
    year?: number
  }

  main: {
    kit: {
      info: any
      config: any
      entity: Record<string, ModelEntity>
      feature: Record<string, any>
      area?: Record<string, ModelArea>
      flow: Record<string, ModelEntityFlow>
      target: Record<string, any>
      option?: Record<string, any>
    }
  }
}


type RelationKind = 'param' | 'segment' | 'query' | 'body' | 'field'


// `entity` is the ancestor's name while apidef builds the model, and its model
// path once the model files are unified.
type ModelRelationLink = {
  kind: RelationKind
  via?: string
  entity: string
}


type ModelEntityRelations = {
  ancestors: ModelRelationLink[][]
  area?: string
}


type ModelArea = {
  name: string
  segment: string
}


type ModelOpMap = Partial<Record<OpName, ModelOp | undefined>>


type ModelFieldOp = {
  type: any
  req: boolean
}


type ModelField = {
  n: string
  h: string
  t: any
  r: boolean
  op: Partial<Record<OpName, ModelFieldOp>>

  sh?: string

  ro?: boolean
  wo?: boolean
  de?: boolean
  fo?: string
  syn?: boolean
  union?: {
    count: number
    branches: number
    depth: number
  }
}


// `ex` holds an advertised parameter example or schema default.
type ModelArg = {
  a?: boolean
  n: string
  or?: string
  t: any
  k: ArgKind
  r: boolean
  ex?: any
  style?: string
  explode?: boolean
}


// Where a list's page keeps its metadata, as body paths beside `t.res`, and
// the parameters that ask for a page, each by its name on the wire.
type ModelPage = {
  total?: string
  cursor?: string
  more?: string
  next?: string
  pages?: string
  size?: string
  param?: { page?: string, limit?: string, cursor?: string }
  start?: number
}


// Transport a point speaks. 'http' is the default and covers every
// OpenAPI-derived point; 'graphql' points carry a `graphql` block instead
// of relying on method+path (they synthesize method 'POST' and empty
// segments so the HTTP-shaped machinery downstream keeps working unchanged).
type PointKind = 'http' | 'graphql'


type ModelGraphqlPage = {
  style: string
  nodes: string
  cursor: string
  more: string
}


type ModelGraphqlVar = {
  name: string
  from: string
  gqltype: string
}


type ModelGraphql = {
  optype: 'query' | 'mutation'
  field: string
  doc: string
  vars: ModelGraphqlVar[]
  page?: ModelGraphqlPage
}


type ModelPathSegment = {
  lit?: string
  var?: string
}


type BodyKind = 'json' | 'raw' | 'multipart' | 'form'


type ModelBodyField = {
  name: string
  required?: boolean
  binary?: boolean
  list?: boolean
  join?: string
  style?: 'deepObject'
  media?: string
}


// One media type of a request body or a success response.
type ModelBody = {
  kind: BodyKind
  media: string
  binary?: boolean
  fields?: ModelBodyField[]
  alternatives?: ModelBody[]
}


type ModelPoint = {
  co?: { version: 2, id: string, source: string }
  cr?: Credential
  li?: boolean | Record<string, any>
  o: string
  k?: PointKind
  gq?: ModelGraphql
  m: MethodName
  s: ModelPathSegment[]
  r: Partial<{
    param: Record<string, string>
    query: Record<string, string>
    header: Record<string, string>
    cookie: Record<string, string>
  }>
  g: Partial<{
    params: ModelArg[]
    query: ModelArg[]
    header: ModelArg[]
    cookie: ModelArg[]
  }>
  t: {
    req?: any
    res?: any
    page?: ModelPage
  }
  q: {
    exist: string[]
    $action?: string
  }
  rb?: ModelBody
  // false for none, as aontu drops an optional key holding an empty list.
  bf?: string[] | false
  br?: string[] | false
  nb?: boolean
  rs?: ModelBody
  bn?: ModelBinary
  sv?: ModelServer[]
}


// A server a point's operation, or its path item, declares for itself.
type ModelServer = {
  url: string
  template?: string
  description?: string
  variables?: Record<string, any>
}


// The file a point moves, directly or by a link its answer hands out.
type ModelBinary = {
  field?: string
  head?: boolean
  max?: number
  link?: ModelLink[]
}


type ModelLink = {
  url: string
  slot: string
  dir: 'read' | 'write'
  expires?: string
  method?: string
  headers?: string | Record<string, string>
  fields?: string
  digest?: string
  session?: string
  origins?: string[]
  send?: { method?: string, headers?: Record<string, string>, file?: string }
  complete?: { op: string, action?: string, fields?: Record<string, string> }
  media?: string
}


type ModelSession = {
  dialect: string
  append?: string
  offset?: string
  part?: ModelSessionOp & { first?: number }
  complete?: ModelSessionOp & { list?: string, item?: string | Record<string, string> }
  abort?: ModelSessionOp
  held?: ModelSessionOp
  size?: {
    part?: number | string
    total?: string
    min?: number
    max?: number
    multiple?: number
    count?: number
  }
  slot?: { entity: string, action: string }
}


// One operation of a session in parts. A value is a path in the session's
// record, or stands in braces and is computed for each request.
type ModelSessionOp = {
  entity?: string
  op: string
  action?: string
  fields?: Record<string, string>
}


type ModelOp = {
  name: OpName
  points: ModelPoint[]
}


type ModelEntity = {
  name: string
  Name?: string
  NAME?: string
  op: ModelOpMap
  fields: Record<string, ModelField>
  id?: {
    name: string
    field: string
    parts?: string[]
    sep?: string
    from?: Record<string, string>
  }
  relations: ModelEntityRelations
  session?: ModelSession
}


type ModelEntityFlow = {
  name: string,
  entity: string
  kind: string
  step: ModelEntityFlowStep[]
  active?: boolean
}


// Per-step input cluster. Test-generators name the variables they emit by
// reading these slots, falling back to derived defaults. All fields are
// optional — `newFlowStep` in transform/flowstep.ts guarantees the input
// object itself exists, so consumers don't need to null-check `step.i`.
type ModelEntityFlowStepInput = {
  ref?: string
  entvar?: string
  matchvar?: string
  datavar?: string
  listvar?: string
  resdatavar?: string
  markdefvar?: string
  srcdatavar?: string
  suffix?: string
  textfield?: string
  id?: any
  [extra: string]: any
}


type ModelEntityFlowStepValidator = {
  apply: string
  def: Record<string, any>
}

type ModelEntityFlowStepSpec = {
  apply: string
  def: Record<string, any>
}


type ModelEntityFlowStep = {
  a?: boolean
  o: OpName
  i: ModelEntityFlowStepInput
  m: Record<string, any>
  d: Record<string, any>
  s: ModelEntityFlowStepSpec[]
  v: ModelEntityFlowStepValidator[]
  f?: ModelFlowFile[]
}


// Content a file flow step moves, described by a length and a seed.
type ModelFlowFile = {
  via: 'slot' | 'field' | 'body'
  action: string
  field?: string
  dir: 'put' | 'get'
  content: 'bytes' | 'text'
  size?: number
  seed?: number
}


export type {
  OpName,
  ArgKind,
  PointKind,
  ModelGraphql,
  ModelGraphqlVar,
  ModelGraphqlPage,
  NamesCluster,
  Model,
  RelationKind,
  ModelRelationLink,
  ModelEntityRelations,
  ModelArea,
  ModelOpMap,
  ModelFieldOp,
  ModelField,
  ModelArg,
  ModelBinary,
  ModelLink,
  ModelSession,
  ModelSessionOp,
  ModelPoint,
  ModelServer,
  ModelPage,
  ModelPathSegment,
  BodyKind,
  ModelBodyField,
  ModelBody,
  ModelOp,
  ModelEntity,
  ModelEntityFlow,
  ModelEntityFlowStep,
  ModelEntityFlowStepInput,
  ModelEntityFlowStepValidator,
  ModelEntityFlowStepSpec,
  ModelFlowFile,
}
