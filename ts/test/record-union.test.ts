/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// A record that may be one of several objects, as list items and as a single
// response, gives the entity the fields of each: required only where each
// alternative requires it, and typed as one of the types they declare.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { ApiDef } from '../dist/apidef'


const DEF = 'record-union-def.json'

const FIELDS: Record<string, any> = {
  model: {
    context_window: { t: '`$INTEGER`', r: false },
    created_at: { t: '`$STRING`', r: false, fo: 'date-time' },
    display_name: { t: '`$STRING`', r: true, sh: 'The name a person reads.' },
    id: { t: '`$STRING`', r: true },
    object: { t: '`$STRING`', r: true },
    size: { t: ['`$ONE`', ['`$INTEGER`', '`$STRING`']], r: false },
  },
  voice: {
    id: { t: '`$STRING`', r: true },
    language: { t: '`$STRING`', r: false },
    name: { t: '`$STRING`', r: true },
    source_id: { t: '`$STRING`', r: false },
  },
}


const staged: string[] = []


// A failed build writes apidef-warnings.txt to the working directory, so the
// run works from its own project.
async function entities(): Promise<Record<string, any>> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-record-union-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n')
  const cwd = process.cwd()
  process.chdir(dir)
  try {
    const run = await ApiDef.makeBuild({ folder })
    const bres = await run({ name: 'record-union', def: DEF }, {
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
    return bres.apimodel.main.kit.entity
  }
  finally {
    process.chdir(cwd)
  }
}


function fields(ent: any): Record<string, any> {
  return Object.fromEntries(Object.values<any>(ent.fields).map((field: any) => [field.n,
    Object.fromEntries(['t', 'r', 'sh', 'fo', 'op'].filter((key) => null != field[key])
      .map((key) => [key, field[key]]))]))
}


describe('record-union', () => {
  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('list items and a single response of two records give the fields of each', async () => {
    const ents = await entities()
    assert.deepStrictEqual(fields(ents.model), FIELDS.model)
    assert.deepStrictEqual(fields(ents.voice), FIELDS.voice)
  })
})
