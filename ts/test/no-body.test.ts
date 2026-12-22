/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// A point whose operation declares no request body says so, where its method
// may carry one, so a generator can leave the body out.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { ApiDef } from '../dist/apidef'


const DEF = 'no-body-def.json'

const staged: string[] = []


// A failed build writes apidef-warnings.txt to the working directory, so the
// run works from its own project.
async function entities(): Promise<Record<string, any>> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-no-body-'))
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
    const bres = await run({ name: 'no-body', def: DEF }, {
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


function bodiless(ent: any): Record<string, boolean> {
  return Object.fromEntries(Object.values<any>(ent.op).flatMap((op: any) => op.points)
    .map((point: any) => [point.m + ' ' + point.o, true === point.nb]))
}


describe('no-body', () => {
  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('only the post that declares no request body says so', async () => {
    const ents = await entities()
    assert.deepStrictEqual(bodiless(ents.thing), {
      'DELETE /v1/things/{id}': false,
      'GET /v1/things/{id}': false,
      'POST /v1/things': false,
      'POST /v1/things/{id}/rename': false,
      'POST /v1/things/{id}/secrets': true,
    })
  })
})
