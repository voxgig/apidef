/* Copyright (c) 2025 Voxgig, MIT License */

import * as Fs from 'node:fs'

import { Pino, prettyPino } from '@voxgig/util'
import { Shape, Open, Any } from 'shape'

import type { ResolvedSpec } from './resolved'
import type { ModelPage, OpName, RelationKind } from './model'


const KIT = 'kit'


type FsUtil = typeof Fs
type Log = ReturnType<typeof prettyPino>


type TypeName =
  'String' |
  'Number' |
  'Integer' |
  'Boolean' |
  'Null' |
  'Array' |
  'Object' |
  'Any'


type ApiDefOptions = {
  def?: string
  fs?: any
  pino?: ReturnType<typeof Pino>
  debug?: boolean | string
  folder?: string
  meta?: Record<string, any>
  outprefix?: string
  strategy?: string

  // Input format. Defaults to 'OpenAPI'; sniffed from the def file name
  // when not given (see resolveKind in apidef.ts).
  kind?: DefKind

  // GraphQL-only build inputs. A GraphQL schema carries neither a
  // deployment URL nor an HTTP auth declaration, so both must be supplied
  // out of band (see docs/design/graphql-ingestion.md).
  endpoint?: string
  auth?: ApiDefAuthOption
  server?: string

  why?: {
    show?: boolean
  }
}


type DefKind = 'OpenAPI' | 'GraphQL'


// Auth descriptor for schema formats that cannot declare their own. When
// omitted for a GraphQL build, no auth signal is emitted either way, so the
// SDK's own config governs; set `active: false` to state a public API
// explicitly (which suppresses generated auth code, as an OpenAPI spec with
// no security schemes does).
type ApiDefAuthOption = {
  active?: boolean
  scheme?: string
  type?: string
  in?: string
  name?: string
  prefix?: string
}

const ControlShape = Shape({
  step: {
    parse: true,
    guide: true,
    transformers: true,
    builders: true,
    generate: true,
  }
})
const OpenControlShape = Shape(Open(ControlShape.node()), { name: 'Control' })

type Control = ReturnType<typeof ControlShape>



const ModelShape = Shape({
  name: String,
  def: String,
  main: {
    [KIT]: {},
    def: {},
    api: {
      guide: {},
      entity: {},
    },
    // Per-model overrides. `custom.plurals` is a plural → singular map
    // consulted by depluralize() before the built-in IRREGULARS table
    // and rule chain. Use for API-specific terminology where the
    // generic English rules misclassify a name — e.g. {axes: axe}
    // for a fitness API where the singular is "axe" not "axis".
    custom: {
      plurals: {},
    },
  }
})
const OpenModelShape = Shape(Open(ModelShape.node()), { name: 'Model' })

type Model = ReturnType<typeof ModelShape>


const BuildShape = Shape({
  spec: {
    base: '',
    path: '',
    debug: '',
    use: {},
    res: [],
    require: '',
    log: {},
    fs: Any(),
    dryrun: false,
    buildargs: {},
    watch: {
      mod: true,
      add: true,
      rem: true,
    }
  }
})
const OpenBuildShape = Shape(Open(BuildShape.node()))

type Build = ReturnType<typeof BuildShape>



type ApiModel = {
  main: {
    kit: {
      info: Record<string, any>
      entity: Record<string, any>
      area?: Record<string, any>
      flow: Record<string, any>
    }
  }
}


type KitModel = {
  info: Record<string, any>
  entity: Record<string, any>
  area?: Record<string, any>
  flow: Record<string, any>
}




type ApiDefResult = {
  ok: boolean
  // True when apidef wrote model source files (e.g. entity / flow aontu files).
  // Producer host (voxgig-model) uses this to re-resolve the unified model
  // before downstream actions run, so they see the freshly written sources.
  reload?: boolean
  start: number
  end: number
  steps: string[]
  err?: any
  ctrl?: Control
  guide?: any
  apimodel?: any
  ctx?: any
  jres?: any
}


type Metrics = {
  count: {
    path: number
    method: number
    origcmprefs: Record<string, number>,
    cmp: number
    tag: number
    entity: number
  }
  found: {
    cmp: Record<string, any>,
    tag: Record<string, any>,
  }
}



type ApiDefContext = {
  fs: any,
  // True only when the caller supplied ApiDefOptions.fs (e.g. memfs), as
  // opposed to the node:fs default. aontu/@tabnas/multisource treats the
  // presence of an injected fs as "paths are POSIX", so forwarding the real
  // node:fs breaks include resolution on Windows. See guide/guide.ts.
  fsInjected: boolean,
  log: any,
  spec: any,
  opts: any,
  util: any,
  defpath: string,
  model: any,
  apimodel: any,
  guide: any,
  def: any,
  note: any,
  warn: any,
  metrics: Metrics,
  work: Record<string, any>

  resolved?: ResolvedSpec
  nearmiss?: NearMissEntry[]

  // Warnings about what an operation reads, held until the project guide is read.
  settle?: ReadWarning[]
}


type ReadWarning = {
  method: string
  path: string
  subject: string
  advice: string
}


// A route whose evidence named something other than its entity.
type NearMissEntry = {
  route: string
  entity: string
  margin: number
  support: string[]
  alternatives: { name: string, sources: string[] }[]
}


type Warner = {
  history: ({ point: string, when: number } & Record<string, any>)[],
  point: string,
} & ((details: Record<string, any>) => void)


import type {
  CmpDesc,
  BasicMethodDesc,
} from './desc'

type MethodName = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS' | 'QUERY' | 'TRACE' | ''



type Guide = {
  metrics: GuideMetrics
  entity: Record<string, GuideEntity>
  control: GuideControl
  security?: Record<string, GuideSecurity>
  require?: Record<string, string[]>[]
  server?: Record<string, GuideServer>
  area?: Record<string, { active?: boolean }>
  leave?: GuideLeave
}

type GuideLeave = {
  deprecated?: boolean
  internal?: boolean
  credential?: { except?: string[] }
}

type HashOutput = 'hex' | 'base64' | 'base64url'

type GuideSecurity = {
  type: 'hmac' | 'http' | 'apiKey' | 'oauth2' | 'openIdConnect'
  primary?: boolean
  hmac?: GuideHmac
  in?: string
  name?: string
  scheme?: string
}

type GuideHmac = {
  header: string
  value: string
  sign: string
  digest: 'sha256' | 'sha512'
  key: 'utf8' | 'hex' | 'base64'
  output: HashOutput
  body: { digest: 'sha256' | 'sha512', output: HashOutput }
  nonce: { bytes: number, output: HashOutput }
  time: 'unix' | 'unixms' | 'iso'
  path: 'path' | 'path+query'
}

type GuideServer = {
  url?: string
  description?: string
  scheme?: string
}

type GuideControl = {}

type GuideMetrics = {
  count: {
    path: number
    field: number
    method: number
    entity: number
    tag: number
    cmp: number
    origcmprefs: Record<string, number>
  },
  found: {
    tag: Record<string, string>
    cmp: Record<string, string>
  }
}


type GuideEntity = {
  id?: {
    parts?: string[]
    sep?: string
    composite?: boolean
    // Corrects WHERE A PART LIVES in a response, per part, so a spec can fix
    // one mapping without restating the others — the heuristic gets most of
    // them right and the odd one wrong.
    from?: Record<string, string>
  }

  name: string
  orig: string
  // `false` drops the entity downstream (transform/entity.ts). Emitted by
  // the heuristic for an access-token exchange, and editable in guide.aontu —
  // which is the ONLY correction surface (ADR-002).
  active?: boolean
  // Why the heuristic deactivated it, so guide.aontu reads as a record of a
  // decision rather than an unexplained `active: false`.
  why_inactive?: string
  session?: GuideSession
  relation?: Record<string, GuideRelation>
  area?: string | false
  field?: Record<string, GuidePath>
  path: Record<string, GuidePath>
}

type GuideRelation = {
  active?: boolean
  kind?: RelationKind
  via?: string
}

type GuideSession = {
  active?: boolean
  why_inactive?: string
  dialect?: string
  path?: string
  append?: string
  offset?: string
  slot?: { entity: string, action: string }
  part?: GuideSessionOp & { first?: number | false }
  complete?: GuideSessionOp & {
    list?: string | false
    item?: string | false | Record<string, string | false>
  }
  abort?: GuideSessionOp
  held?: GuideSessionOp
  size?: {
    part?: number | string | false
    total?: string | false
    min?: number | false
    max?: number | false
    multiple?: number | false
    count?: number | false
  }
}

// One operation of a session in parts, with the value of each argument by its name.
type GuideSessionOp = {
  active?: boolean
  why_inactive?: string
  entity?: string | false
  op?: string
  action?: string | false
  fields?: Record<string, string | false>
}

type GuidePath = {
  why_path: string[]
  action: Record<string, GuidePathAction>
  rename: {
    param: Record<string, GuideRenameParam>
  }
  op: Record<string, GuidePathOp>
}

type GuidePathAction = {
  kind?: string
  active?: boolean
  why_inactive?: string
  why_action: string[]
  binary?: GuideBinary
}

type GuideBinary = {
  active?: boolean
  why_inactive?: string
  field?: string | false
  head?: boolean
  max?: number | false
}

// A link to a file an operation's answer hands out, keyed by where its URL is.
type GuideLink = {
  active?: boolean
  why_inactive?: string
  slot?: string
  dir?: 'read' | 'write'
  expires?: string | false
  method?: string | false
  headers?: string | Record<string, string> | false
  fields?: string | false
  digest?: string | false
  session?: string | false
  origins?: string[]
  send?: { method?: string, headers?: Record<string, string>, file?: string }
  complete?: { op?: OpName, action?: string, fields?: Record<string, string> }
  media?: string
}

type GuideRenameParam = {
  target: string
  why_rename: string[]
}

type GuidePathOp = {
  live?: boolean | Record<string, any>
  contract?: Record<string, any>
  method: string
  // The operation, where the key is none: the path has another method for it.
  op?: string
  // GraphQL root-field ops carry the operation type instead of relying on
  // an HTTP verb (points still synthesize method 'POST').
  optype?: string
  why_op: string[]
  body?: {
    media?: string
  }
  response?: {
    media?: string
  }
  link?: Record<string, GuideLink>
  transform: {
    req: any
    res: any
    page?: ModelPage
  }
}


export {
  KIT,

  OpenControlShape,
  OpenModelShape,
  OpenBuildShape,
}


export type {
  Guide,
  GuideMetrics,
  GuideSecurity,
  GuideHmac,
  GuideServer,
  GuideLeave,
  GuideEntity,
  GuideRelation,
  GuidePath,
  GuidePathAction,
  GuideBinary,
  GuideLink,
  GuideSession,
  GuideSessionOp,
  GuideRenameParam,
  GuidePathOp,
  NearMissEntry,
  ReadWarning,

  KitModel,

  MethodName,
  TypeName,
  Log,
  FsUtil,
  ApiDefOptions,
  DefKind,
  ApiDefAuthOption,
  ApiDefResult,
  Control,
  Model,
  Build,
  ApiModel,
  ApiDefContext,
  Warner,
  Metrics,
}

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
  RelationKind,
  ModelRelationLink,
  ModelEntityRelations,
  ModelArea,
  ModelOpMap,
  ModelFieldOp,
  ModelField,
  ModelArg,
  ModelPoint,
  ModelOp,
  ModelEntity,
} from './model'

