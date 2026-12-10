/* Copyright (c) 2026 Voxgig Ltd, MIT License */

// A security scheme and servers the definition does not declare, written in
// the guide and recorded in the model. The definition is shaped like
// PayConex's: Basic alone, on one server, while the API signs with HMAC in
// production and takes Basic only on its certification server.

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import * as Path from 'node:path'

import { test, describe, after } from 'node:test'
import assert from 'node:assert'

import { Aontu } from 'aontu'

import { ApiDef } from '../dist/apidef'
import { topTransform } from '../dist/transform/top'


const DEF = 'hmac-guide-def.json'

const PAYCONEX_GUIDE = [
  "guide: security: hmac: { type: 'hmac', primary: true }",
  "guide: server: prod: { url: 'https://api.payconex.net/', scheme: 'hmac' }",
  "guide: server: cert: { url: 'https://api-cert.payconex.net', scheme: 'basicAuth' }",
  '',
].join('\n')

const HMAC = {
  header: 'authorization',
  value: 'Hmac id="{id}", nonce="{nonce}", timestamp="{timestamp}", response="{signature}"',
  sign: '{method} {path}\n{nonce}\n{timestamp}\n\n{bodyhash}',
  digest: 'sha256',
  key: 'utf8',
  output: 'hex',
  body: { digest: 'sha256', output: 'hex' },
  nonce: { bytes: 32, output: 'hex' },
  time: 'unix',
  path: 'path',
}

const BASIC = {
  type: 'http', http: 'basic', in: 'header', name: 'Authorization', prefix: 'Basic',
}

const TOKENS = 'method, path, query, host, contenttype, nonce, timestamp, bodyhash, id and signature'

const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8')


const staged: string[] = []


function stage(guide: string): string {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-hmac-guide-'))
  staged.push(dir)
  const folder = Path.join(dir, 'model')
  Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true })
  Fs.mkdirSync(Path.join(dir, 'def'))
  Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF))
  Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'),
    '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide)
  return folder
}


// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(guide: string, write = false): Promise<any> {
  const folder = stage(guide)
  const cwd = process.cwd()
  process.chdir(Path.dirname(folder))
  try {
    const run = await ApiDef.makeBuild({ folder })
    const bres = await run({ name: 'hmac-guide', def: DEF }, {
      spec: {
        base: folder,
        buildargs: {
          apidef: {
            ctrl: {
              step: {
                parse: true, guide: true, transformers: true,
                builders: write, generate: write,
              }
            }
          }
        }
      }
    }, {})
    return { ...bres, folder }
  }
  finally {
    process.chdir(cwd)
  }
}


function messages(bres: any): string[] {
  return bres.err.errs().map((err: any) => err.message)
}


describe('hmac-guide', () => {

  after(() => {
    for (const dir of staged) {
      Fs.rmSync(dir, { recursive: true, force: true })
    }
  })


  test('the guide declares the scheme and servers the definition omits', async () => {
    const bres = await build(PAYCONEX_GUIDE)
    assert.strictEqual(bres.ok, true, String(bres.err?.message))

    const info = bres.apimodel.main.kit.info
    assert.deepStrictEqual(info.scheme, { hmac: { type: 'hmac', hmac: HMAC }, basicAuth: BASIC })
    assert.deepStrictEqual(info.requirement, [['hmac'], ['basicAuth']])
    assert.deepStrictEqual(info.servers, [
      { url: 'https://api.payconex.net/', name: 'prod', scheme: 'hmac' },
      { url: 'https://api-cert.payconex.net', name: 'cert', scheme: 'basicAuth' },
    ])
    assert.strictEqual(info.auth, undefined)
    assert.deepStrictEqual(Object.keys(bres.apimodel.main.kit.entity), ['payment'])
  })


  test('the model schema declares what the guide adds', async () => {
    const info = (await build(PAYCONEX_GUIDE)).apimodel.main.kit.info
    const unified = new Aontu().generate(SCHEMA + '\nmain: kit: info: ' + JSON.stringify(info))
    assert.deepStrictEqual(unified.main.kit.info.scheme, info.scheme)
    assert.deepStrictEqual(unified.main.kit.info.requirement, info.requirement)
    assert.deepStrictEqual(unified.main.kit.info.servers, info.servers)

    const wrong = { ...info.scheme, hmac: { type: 'hmac', hmac: { ...HMAC, digest: 'md5' } } }
    assert.throws(() => new Aontu().generate(
      SCHEMA + '\nmain: kit: info: scheme: ' + JSON.stringify(wrong)), /hmac\.digest/)
  })


  test('the written model reads back the same scheme and servers', async () => {
    const bres = await build(PAYCONEX_GUIDE, true)
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    const text = Fs.readFileSync(Path.join(bres.folder, 'api', 'api-info.aontu'), 'utf8')
    const read = new Aontu().generate(SCHEMA + '\n' + text).main.kit.info
    assert.deepStrictEqual(read.scheme, bres.apimodel.main.kit.info.scheme)
    assert.deepStrictEqual(read.requirement, bres.apimodel.main.kit.info.requirement)
    assert.deepStrictEqual(read.servers, bres.apimodel.main.kit.info.servers)
    assert.strictEqual(read.scheme.hmac.hmac.sign, HMAC.sign)
  })


  test('an hmac block in the guide keeps the defaults it does not replace', async () => {
    const bres = await build(PAYCONEX_GUIDE +
      "guide: security: hmac: hmac: { digest: 'sha512', path: 'path+query', nonce: bytes: 16 }\n")
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    assert.deepStrictEqual(bres.apimodel.main.kit.info.scheme.hmac.hmac, {
      ...HMAC, digest: 'sha512', path: 'path+query', nonce: { bytes: 16, output: 'hex' },
    })
  })


  test('without a guide section the definition keeps its own scheme and server', async () => {
    const bres = await build('')
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    assert.deepStrictEqual(bres.apimodel.main.kit.info.scheme, { basicAuth: BASIC })
    assert.deepStrictEqual(bres.apimodel.main.kit.info.requirement, [['basicAuth']])
    assert.deepStrictEqual(bres.apimodel.main.kit.info.servers,
      [{ url: 'https://api.payconex.net/' }])
  })


  test('an unknown template token fails the guide stage', async () => {
    const bres = await build(PAYCONEX_GUIDE +
      "guide: security: hmac: hmac: sign: '{method} {url}\\n{nonce}'\n")
    assert.strictEqual(bres.ok, false)
    assert.deepStrictEqual(bres.steps, ['parse'])
    assert.deepStrictEqual(messages(bres), [
      '@voxgig/apidef: guide: security scheme `hmac`: hmac.sign names the unknown token {url};' +
      ' the tokens are ' + TOKENS,
    ])
    assert.match(String(bres.err.message), /^SUMMARY \(1 errors\): /)
  })


  test('a server naming a scheme nobody declares fails the guide stage', async () => {
    const bres = await build(PAYCONEX_GUIDE +
      "guide: server: sandbox: { url: 'https://sandbox.payconex.net', scheme: 'basic' }\n")
    assert.strictEqual(bres.ok, false)
    assert.deepStrictEqual(messages(bres), [
      '@voxgig/apidef: guide: server `sandbox`: scheme `basic` is not a security scheme' +
      ' the definition or the guide declares',
    ])
  })


  test('a server may name a set of schemes, joined by +', async () => {
    const bres = await build(PAYCONEX_GUIDE +
      "guide: server: sandbox: { url: 'https://sandbox.payconex.net', scheme: 'hmac+basicAuth' }\n")
    assert.strictEqual(bres.ok, true, String(bres.err?.message))
    const info = bres.apimodel.main.kit.info
    assert.strictEqual(info.servers[2].scheme, 'hmac+basicAuth')
    assert.deepStrictEqual(info.requirement, [['hmac'], ['basicAuth']])
  })


  test('a value outside the guide schema fails as aontu reports it', async () => {
    for (const [line, path] of [
      ["guide: security: hmac: hmac: digest: 'md5'\n", '$.guide.security.hmac.hmac.digest'],
      ["guide: security: other: type: 'hamc'\n", '$.guide.security.other.type'],
    ]) {
      const bres = await build(PAYCONEX_GUIDE + line)
      assert.strictEqual(bres.ok, false)
      assert.ok(String(bres.err.message).includes(path), bres.err.message)
      assert.deepStrictEqual(bres.err.errs()[0].errs().map((err: any) => err.why), ['empty'])
    }
  })


  // A GraphQL schema declares no scheme: the auth option stands in for the
  // definition's, and a guide scheme still secures an API the option calls public.
  test('a GraphQL build merges the guide scheme with the auth option', async () => {
    const info = async (auth: any, guide: any) => {
      const apimodel: any = { main: { kit: {} } }
      await topTransform({
        apimodel,
        def: { graphql: true, info: {}, servers: [{ url: 'https://api.example.com/graphql' }] },
        opts: { auth },
        guide,
        warn: () => undefined,
      })
      return apimodel.main.kit.info
    }
    const key = { type: 'apiKey', in: 'header', name: 'Authorization', prefix: '' }
    const guide = { security: { hmac: { type: 'hmac', primary: true, hmac: HMAC } } }

    const merged = await info({}, guide)
    assert.deepStrictEqual(merged.scheme, { hmac: { type: 'hmac', hmac: HMAC }, apikey: key })
    assert.deepStrictEqual(merged.requirement, [['hmac'], ['apikey']])

    const open = await info({ active: false }, guide)
    assert.deepStrictEqual(open.scheme, { hmac: { type: 'hmac', hmac: HMAC } })
    assert.deepStrictEqual(open.requirement, [['hmac']])
    assert.strictEqual(open.auth, undefined)

    assert.strictEqual((await info({ active: false }, {})).auth, false)
  })

})
