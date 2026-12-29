/* Copyright (c) 2024-2025 Voxgig Ltd, MIT License */

// The shared aontu model is canonical at top-level model/ and mirrored into
// ts/model/ (for npm) and go/model/ (for the Go module) — see AGENTS.md.
// Each packaging system can only ship files under its own root, so the copies
// are physically duplicated. This test fails if they drift; run
// `make sync-model` to re-sync from the canonical model/.

import { test, describe } from 'node:test'
import assert from 'node:assert'

import { readFileSync } from 'node:fs'
import Path from 'node:path'
import { Aontu } from 'aontu'
import type { ModelEntityFlowStep } from '../src/model'


const REPO = Path.resolve(__dirname, '..', '..')
const MODEL_FILES = ['apidef.aontu', 'guide.aontu']


describe('model-mirror', () => {

  test('alias keys preserve the explicit declaration schema', () => {
    const source = readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8')
    const explicit = source.replace(/^(\s*)%([\w-]+):/gm, '$1$2: %$2 =')
    assert.notStrictEqual(source, explicit)
    assert.strictEqual(new Aontu().unify(source, { path: 'model-schema.aontu' }).canon,
      new Aontu().unify(explicit, { path: 'model-schema.aontu' }).canon)
  })


  test('flow-step alias supplies defaults and preserves disabled steps and payload keys', () => {
    const step: ModelEntityFlowStep = {
      o: 'update', a: false,
      m: { op: 'payload', active: false }, d: { input: 'payload' },
      i: { ref: 'widget01' },
      s: [{ apply: 'TextFieldMark', def: { mark: 'mark01' } }],
      v: [{ apply: 'ItemExists', def: { ref: 'widget01' } }],
    }
    const source = readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
      'main:kit:flow:BasicWidgetFlow:' + JSON.stringify({ step: [{ o: 'list' }, step] })
    const model = new Aontu().generate(source)
    assert.deepStrictEqual(model.main.kit.flow.BasicWidgetFlow.step, [
      { a: true, o: 'list', m: {}, d: {}, i: {}, s: [], v: [] }, step,
    ])
  })


  test('a file flow step keeps the content it describes', () => {
    const f = [
      { via: 'field', action: '', field: 'audio', dir: 'put', content: 'bytes', size: 512, seed: 1 },
      { via: 'body', action: 'feed', dir: 'get', content: 'text' },
    ]
    const flow = (file: any) => new Aontu().generate(
      readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
      'main:kit:flow:FileWidgetFlow:' + JSON.stringify({ step: [{ o: 'create', f: file }] }))
    assert.deepStrictEqual(flow(f).main.kit.flow.FileWidgetFlow.step,
      [{ a: true, o: 'create', m: {}, d: {}, i: {}, s: [], v: [], f }])
    assert.throws(() => flow([{ ...f[0], via: 'path' }]), /via/)
  })


  test('op-points and point-args aliases apply compact keys and defaults', () => {
    const point = {
      m: 'GET', o: '/widgets/{id}', s: [{ var: 'id' }],
      g: {
        params: [{ n: 'id', or: 'widget_id', r: true, t: '`$STRING`' }],
        query: [{ n: 'limit', r: false, t: '`$NUMBER`', ex: 0, a: false, style: 'form', explode: false }],
        header: [{ n: 'trace', r: false, t: '`$STRING`', style: 'simple', explode: false }],
        cookie: [{ n: 'session', r: false, t: '`$STRING`', style: 'form', explode: true }],
      },
      q: { exist: ['id'] }, r: { param: { widget_id: 'id' } },
      t: { req: '`reqdata`', res: '`body`' },
      co: { version: 2, id: 'GET /widgets/{id}', source: 'openapi3' }, li: false,
    }
    const source = readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
      'main:kit:entity:widget:op:load:' + JSON.stringify({ name: 'load', points: [point] })
    const model = new Aontu().generate(source)
    const result = model.main.kit.entity.widget.op.load.points[0]
    assert.deepStrictEqual(result, {
      ...point, a: true, k: 'http',
      g: Object.fromEntries(Object.entries(point.g).map(([kind, args]) =>
        [kind, args.map(arg => ({ a: true, ...arg, k: kind === 'params' ? 'param' : kind }))])),
    })
    const unifyArg = (arg: any) => new Aontu().generate(
      readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
      'main:kit:entity:widget:op:load:' + JSON.stringify({ name: 'load', points: [{ ...point, g: { query: [arg] } }] }))
    assert.throws(() => unifyArg({ n: 'limit', r: false, t: '`$NUMBER`', explode: 'no' }), /explode/)
    assert.throws(() => unifyArg({ n: 'limit', r: false, t: '`$NUMBER`', style: true }), /style/)
  })

  test('body alias applies to a request body, a success response and alternatives', () => {
    const rb = {
      kind: 'multipart', media: 'multipart/form-data',
      fields: [{ name: 'file', binary: true, media: 'image/png' }, { name: 'tags', list: true }],
      alternatives: [{ kind: 'raw', media: 'application/octet-stream', binary: true }],
    }
    const rs = { kind: 'json', media: 'application/json', alternatives: [{ kind: 'raw', media: 'image/png', binary: true }] }
    const unify = (bodies: any) => new Aontu().generate(
      readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
      'main:kit:entity:upload:op:create:' + JSON.stringify({
        name: 'create', points: [{ m: 'POST', o: '/uploads', s: [{ lit: 'uploads' }], ...bodies }],
      })).main.kit.entity.upload.op.create.points[0]
    const point = unify({ rb, rs })
    assert.deepStrictEqual([point.rb, point.rs], [rb, rs])
    assert.throws(() => unify({ rb: { ...rb, kind: 'bytes' } }), /rb\.kind/)
    assert.throws(() => unify({ rs: { ...rs, alternatives: [{ kind: 'xml', media: 'a/b' }] } }),
      /rs\.alternatives\.0\.kind/)
  })

  for (const [key, what] of [['bf', 'declares'], ['br', 'requires']]) {
    test('what a body ' + what + ' is names or false, as an empty list arrives as no key', () => {
      const unify = (names: any) => new Aontu().generate(
        readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
        'main:kit:entity:note:op:create:' + JSON.stringify({
          name: 'create',
          points: [{
            m: 'POST', o: '/notes', s: [{ lit: 'notes' }], ...(undefined === names ? {} : { [key]: names }),
          }],
        })).main.kit.entity.note.op.create.points[0]
      assert.deepStrictEqual(unify(['text', 'title'])[key], ['text', 'title'])
      assert.strictEqual(unify(false)[key], false)
      assert.ok(!(key in unify(undefined)))
      assert.ok(!(key in unify([])))
      assert.throws(() => unify(true), new RegExp(key))
      assert.throws(() => unify([1]), new RegExp(key))
    })
  }

  test('a point says with a flag that its operation declares no request body', () => {
    const unify = (nb: any) => new Aontu().generate(
      readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
      'main:kit:entity:thing:op:create:' + JSON.stringify({
        name: 'create',
        points: [{ m: 'POST', o: '/things', s: [{ lit: 'things' }], nb }],
      })).main.kit.entity.thing.op.create.points[0]
    assert.strictEqual(unify(true).nb, true)
    assert.throws(() => unify('yes'), /nb/)
  })

  test('entity-field alias uses compact keys and defaults activation', () => {
    const fields = {
      id: { n: 'id', h: 'Id', r: true, t: '`$STRING`' },
      secret: { n: 'secret', h: 'Secret', r: false, t: '`$STRING`', a: false,
        sh: 'A secret.', ro: true, wo: true, de: true, fo: 'password' },
      ref: { n: 'ref', h: 'Ref', r: false, t: '`$STRING`', syn: true },
    }
    const schema = readFileSync(Path.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n'
    const source = schema + 'main:kit:entity:widget:fields:' + JSON.stringify(fields)
    const model = new Aontu().generate(source)
    assert.deepStrictEqual(model.main.kit.entity.widget.fields,
      { id: { ...fields.id, a: true }, secret: fields.secret, ref: { ...fields.ref, a: true } })
    assert.throws(() => new Aontu().generate(schema + 'main:kit:entity:widget:fields:' +
      JSON.stringify({ ref: { ...fields.ref, syn: 'yes' } })))
  })

  for (const file of MODEL_FILES) {
    test(`ts/model/${file} matches canonical model/${file}`, () => {
      const canonical = readFileSync(Path.join(REPO, 'model', file), 'utf8')
      const tsMirror = readFileSync(Path.join(REPO, 'ts', 'model', file), 'utf8')
      assert.strictEqual(
        tsMirror, canonical,
        `ts/model/${file} drifted from model/${file} — run: make sync-model`)
    })

    test(`go/model/${file} matches canonical model/${file}`, () => {
      const canonical = readFileSync(Path.join(REPO, 'model', file), 'utf8')
      const goMirror = readFileSync(Path.join(REPO, 'go', 'model', file), 'utf8')
      assert.strictEqual(
        goMirror, canonical,
        `go/model/${file} drifted from model/${file} — run: make sync-model`)
    })
  }

})
