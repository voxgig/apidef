/* Copyright (c) 2026 Voxgig Ltd, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import assert from 'node:assert'

import { Pino } from '@voxgig/util'

import { ApiDef } from '../dist/apidef'


const DEFS = Path.join(__dirname, '..', 'test', 'def')


// The model of a GraphQL definition in test/def, with what a project adds to its guide.
async function graphqlModel(def: string, guide: string = ''): Promise<any> {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-graphql-model-'))
  try {
    const folder = Path.join(dir, 'model')
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
    Fs.mkdirSync(Path.join(dir, 'def'))
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
      '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide)
    Fs.copyFileSync(Path.join(DEFS, def), Path.join(dir, 'def', def))

    const build = await ApiDef.makeBuild({ folder, endpoint: 'https://api.example.test/graphql' })
    const step = { parse: true, guide: true, transformers: true, builders: false, generate: false }
    const bres = await build({ name: 'graphql', def }, {
      log: Pino({ level: 'info' }, { write: () => undefined }),
      spec: { base: folder, buildargs: { apidef: { ctrl: { step } } } },
    }, {})
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    return bres.apimodel.main.kit
  }
  finally {
    Fs.rmSync(dir, { recursive: true, force: true })
  }
}


export {
  DEFS,
  graphqlModel,
}
