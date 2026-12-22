/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// A query, header or cookie argument keeps the name the definition declares,
// unless the guide renames it; a path parameter takes its canonical name.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { ApiDef } from '../dist/apidef'


const DEF = 'declared-names-def.json'

const GUIDE_RENAME = 'guide: entity: item: path: "/boxes/{box_id}/items": rename: {\n' +
  '  query: { include_sources: include_source, owner_ids: owner_id }\n' +
  '  header: { "X-Request-Ids": request_id }\n' +
  '  cookie: { session_tokens: session_token }\n' +
  '}\n'

const staged: string[] = []


// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(guide: string): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-declared-names-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide)
  const cwd = process.cwd()
  process.chdir(dir)
  try {
    const run = await ApiDef.makeBuild({ folder })
    const bres = await run({ name: 'declared-names', def: DEF }, {
      spec: {
        base: folder,
        buildargs: {
          apidef: {
            ctrl: {
              step: {
                parse: true, guide: true, transformers: true, builders: false, generate: false,
              }
            }
          }
        }
      }
    }, {})
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    return bres
  }
  finally {
    process.chdir(cwd)
  }
}


// Each point's argument names by location, and its selection, keyed `METHOD path`.
function points(bres: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const ent of Object.values(bres.apimodel.main.kit.entity) as any[]) {
    for (const op of Object.values(ent.op) as any[]) {
      for (const point of op.points) {
        const names: Record<string, string[]> = {}
        for (const kind of ['params', 'query', 'header', 'cookie']) {
          if (null != point.g?.[kind]) {
            names[kind] = point.g[kind].map((arg: any) => arg.n)
          }
        }
        out[point.m + ' ' + point.o] = { ...names, exist: point.q?.exist ?? [] }
      }
    }
  }
  return out
}


function argType(bres: any, name: string): any {
  for (const ent of Object.values(bres.apimodel.main.kit.entity) as any[]) {
    for (const op of Object.values(ent.op) as any[]) {
      for (const point of op.points) {
        const arg = (point.g?.query ?? []).find((arg: any) => name === arg.n)
        if (null != arg) {
          return arg.t
        }
      }
    }
  }
}


describe('declared-names', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  test('each argument keeps its declared name', async () => {
    const bres = await build('')
    assert.deepStrictEqual(points(bres), {
      'GET /boxes/{box_id}/items': {
        params: ['box_id'],
        query: ['include_sources', 'owner_ids', 'pageSize'],
        header: ['X-Request-Ids'],
        cookie: ['session_tokens'],
        exist: ['box_id'],
      },
      'PUT /boxes/{box_id}/items': {
        params: ['box_id'],
        query: ['parents', 'path'],
        exist: ['box_id', 'path'],
      },
      'GET /boxes/{box_id}/items/{item_id}': {
        params: ['box_id', 'id'],
        query: ['fields'],
        exist: ['box_id', 'fields', 'id'],
      },
    })
    assert.strictEqual(argType(bres, 'pageSize'), '`$INTEGER`')
  })


  test('the guide renames a query, header or cookie argument', async () => {
    const bres = await build(GUIDE_RENAME)
    assert.deepStrictEqual(points(bres)['GET /boxes/{box_id}/items'], {
      params: ['box_id'],
      query: ['include_source', 'owner_id', 'pageSize'],
      header: ['request_id'],
      cookie: ['session_token'],
      exist: ['box_id'],
    })
  })
})
