/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// A record an envelope holds as a union beside null, as FastAPI writes an
// optional one, gives the entity the fields the plain reference gives.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { ApiDef } from '../dist/apidef'


const DEF = 'nullable-record-def.json'

const FIELDS = {
  id: { t: '`$STRING`', r: true },
  summary: { t: '`$STRING`', r: true },
  text: { t: '`$STRING`', r: false, op: { create: { req: true, type: '`$STRING`' } } },
  words_saved: { t: '`$INTEGER`', r: true },
}


const staged: string[] = []


// A failed build writes apidef-warnings.txt to the working directory, so the
// run works from its own project.
async function entities(): Promise<Record<string, any>> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-nullable-record-'))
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
    const bres = await run({ name: 'nullable-record', def: DEF }, {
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
  return Object.fromEntries(Object.values<any>(ent.fields).map((field: any) =>
    [field.n, { t: field.t, r: field.r, ...(null == field.op ? {} : { op: field.op }) }]))
}


describe('nullable-record', () => {
  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a record beside null gives the fields of a plain reference', async () => {
    const ents = await entities()
    assert.deepStrictEqual(fields(ents.digest), FIELDS)
    assert.deepStrictEqual(fields(ents.summary), FIELDS)
    assert.deepStrictEqual(fields(ents.abstract), FIELDS)
  })
})
