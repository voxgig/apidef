/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// A header parameter that carries an apiKey scheme's credential is no argument
// of a point the scheme can call, whether the definition or the guide declares
// the scheme. A point whose own list names only another scheme keeps it.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { ApiDef } from '../dist/apidef'


const GUIDE_SCHEME =
  "guide: security: apikey: { type: 'apiKey', in: 'header', name: 'X-API-Key', primary: true }\n"

const GUIDE_OTHER = GUIDE_SCHEME +
  "guide: security: bearer: { type: 'http', scheme: 'bearer' }\nguide: require: [{ bearer: [] }]\n"

const IGNORED = (route: string) => 'header parameter `X-API-Key` of ' + route +
  ' ignored: scheme `apikey` sends the credential in it'


const staged: string[] = []


// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(def: string, guide: string): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-apikey-header-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide)
  const cwd = process.cwd()
  process.chdir(dir)
  try {
    const run = await ApiDef.makeBuild({ folder })
    const bres = await run({ name: 'apikey-header', def }, {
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


// Each point's header arguments, selection and credential, keyed `METHOD path`.
function points(bres: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (const ent of Object.values(bres.apimodel.main.kit.entity) as any[]) {
    for (const op of Object.values(ent.op) as any[]) {
      for (const point of op.points) {
        out[point.m + ' ' + point.o] = {
          header: (point.g?.header ?? []).map((arg: any) => arg.or),
          exist: point.q?.exist ?? [],
          action: point.q?.$action ?? null,
          cr: point.cr,
        }
      }
    }
  }
  return out
}


function notes(bres: any): string[] {
  return bres.ctx.warn.history.map((warning: any) => warning.note)
    .filter((note: string) => note.startsWith('header parameter'))
}


describe('apikey-header', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  test('the definition declares the scheme', async () => {
    const bres = await build('apikey-header-def.json', '')
    assert.deepStrictEqual(points(bres), {
      'POST /summaries': { header: [], exist: [], action: null, cr: 'required' },
      'POST /summaries/batch': { header: [], exist: [], action: 'batch', cr: 'required' },
      'GET /summaries/{id}': {
        header: ['x-api-key'], exist: ['id', 'x-api-key'], action: null, cr: 'required',
      },
    })
    assert.deepStrictEqual(notes(bres),
      [IGNORED('POST /summaries'), IGNORED('POST /summaries/batch')])
  })


  test('the guide declares the scheme', async () => {
    const bres = await build('apikey-header-guide-def.json', GUIDE_SCHEME)
    assert.deepStrictEqual(points(bres), {
      'POST /summaries': { header: [], exist: [], action: null, cr: 'unspecified' },
      'POST /summaries/batch': { header: [], exist: [], action: 'batch', cr: 'unspecified' },
    })
    assert.deepStrictEqual(notes(bres),
      [IGNORED('POST /summaries'), IGNORED('POST /summaries/batch')])
  })


  test('the guide requires another scheme, so the header stays an argument', async () => {
    const bres = await build('apikey-header-guide-def.json', GUIDE_OTHER)
    assert.deepStrictEqual(points(bres), {
      'POST /summaries': { header: ['X-API-Key'], exist: ['X-API-Key'], action: null, cr: 'required' },
      'POST /summaries/batch': {
        header: ['X-API-Key'], exist: ['X-API-Key'], action: 'batch', cr: 'required',
      },
    })
    assert.deepStrictEqual(notes(bres), [])
  })


  test('with no scheme the header stays an argument', async () => {
    const bres = await build('apikey-header-guide-def.json', '')
    assert.deepStrictEqual(points(bres), {
      'POST /summaries': { header: ['X-API-Key'], exist: ['X-API-Key'], action: null, cr: 'none' },
      'POST /summaries/batch': {
        header: ['X-API-Key'], exist: ['X-API-Key'], action: 'batch', cr: 'none',
      },
    })
    assert.deepStrictEqual(notes(bres), [])
  })
})
