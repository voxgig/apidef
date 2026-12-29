"use strict";
/* Copyright (c) 2024-2025 Voxgig Ltd, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// The shared aontu model is canonical at top-level model/ and mirrored into
// ts/model/ (for npm) and go/model/ (for the Go module) — see AGENTS.md.
// Each packaging system can only ship files under its own root, so the copies
// are physically duplicated. This test fails if they drift; run
// `make sync-model` to re-sync from the canonical model/.
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const node_fs_1 = require("node:fs");
const node_path_1 = __importDefault(require("node:path"));
const aontu_1 = require("aontu");
const REPO = node_path_1.default.resolve(__dirname, '..', '..');
const MODEL_FILES = ['apidef.aontu', 'guide.aontu'];
(0, node_test_1.describe)('model-mirror', () => {
    (0, node_test_1.test)('alias keys preserve the explicit declaration schema', () => {
        const source = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8');
        const explicit = source.replace(/^(\s*)%([\w-]+):/gm, '$1$2: %$2 =');
        node_assert_1.default.notStrictEqual(source, explicit);
        node_assert_1.default.strictEqual(new aontu_1.Aontu().unify(source, { path: 'model-schema.aontu' }).canon, new aontu_1.Aontu().unify(explicit, { path: 'model-schema.aontu' }).canon);
    });
    (0, node_test_1.test)('flow-step alias supplies defaults and preserves disabled steps and payload keys', () => {
        const step = {
            o: 'update', a: false,
            m: { op: 'payload', active: false }, d: { input: 'payload' },
            i: { ref: 'widget01' },
            s: [{ apply: 'TextFieldMark', def: { mark: 'mark01' } }],
            v: [{ apply: 'ItemExists', def: { ref: 'widget01' } }],
        };
        const source = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
            'main:kit:flow:BasicWidgetFlow:' + JSON.stringify({ step: [{ o: 'list' }, step] });
        const model = new aontu_1.Aontu().generate(source);
        node_assert_1.default.deepStrictEqual(model.main.kit.flow.BasicWidgetFlow.step, [
            { a: true, o: 'list', m: {}, d: {}, i: {}, s: [], v: [] }, step,
        ]);
    });
    (0, node_test_1.test)('a file flow step keeps the content it describes', () => {
        const f = [
            { via: 'field', action: '', field: 'audio', dir: 'put', content: 'bytes', size: 512, seed: 1 },
            { via: 'body', action: 'feed', dir: 'get', content: 'text' },
        ];
        const flow = (file) => new aontu_1.Aontu().generate((0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
            'main:kit:flow:FileWidgetFlow:' + JSON.stringify({ step: [{ o: 'create', f: file }] }));
        node_assert_1.default.deepStrictEqual(flow(f).main.kit.flow.FileWidgetFlow.step, [{ a: true, o: 'create', m: {}, d: {}, i: {}, s: [], v: [], f }]);
        node_assert_1.default.throws(() => flow([{ ...f[0], via: 'path' }]), /via/);
    });
    (0, node_test_1.test)('op-points and point-args aliases apply compact keys and defaults', () => {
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
        };
        const source = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
            'main:kit:entity:widget:op:load:' + JSON.stringify({ name: 'load', points: [point] });
        const model = new aontu_1.Aontu().generate(source);
        const result = model.main.kit.entity.widget.op.load.points[0];
        node_assert_1.default.deepStrictEqual(result, {
            ...point, a: true, k: 'http',
            g: Object.fromEntries(Object.entries(point.g).map(([kind, args]) => [kind, args.map(arg => ({ a: true, ...arg, k: kind === 'params' ? 'param' : kind }))])),
        });
        const unifyArg = (arg) => new aontu_1.Aontu().generate((0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
            'main:kit:entity:widget:op:load:' + JSON.stringify({ name: 'load', points: [{ ...point, g: { query: [arg] } }] }));
        node_assert_1.default.throws(() => unifyArg({ n: 'limit', r: false, t: '`$NUMBER`', explode: 'no' }), /explode/);
        node_assert_1.default.throws(() => unifyArg({ n: 'limit', r: false, t: '`$NUMBER`', style: true }), /style/);
    });
    (0, node_test_1.test)('body alias applies to a request body, a success response and alternatives', () => {
        const rb = {
            kind: 'multipart', media: 'multipart/form-data',
            fields: [{ name: 'file', binary: true, media: 'image/png' }, { name: 'tags', list: true }],
            alternatives: [{ kind: 'raw', media: 'application/octet-stream', binary: true }],
        };
        const rs = { kind: 'json', media: 'application/json', alternatives: [{ kind: 'raw', media: 'image/png', binary: true }] };
        const unify = (bodies) => new aontu_1.Aontu().generate((0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
            'main:kit:entity:upload:op:create:' + JSON.stringify({
            name: 'create', points: [{ m: 'POST', o: '/uploads', s: [{ lit: 'uploads' }], ...bodies }],
        })).main.kit.entity.upload.op.create.points[0];
        const point = unify({ rb, rs });
        node_assert_1.default.deepStrictEqual([point.rb, point.rs], [rb, rs]);
        node_assert_1.default.throws(() => unify({ rb: { ...rb, kind: 'bytes' } }), /rb\.kind/);
        node_assert_1.default.throws(() => unify({ rs: { ...rs, alternatives: [{ kind: 'xml', media: 'a/b' }] } }), /rs\.alternatives\.0\.kind/);
    });
    for (const [key, what] of [['bf', 'declares'], ['br', 'requires']]) {
        (0, node_test_1.test)('what a body ' + what + ' is names or false, as an empty list arrives as no key', () => {
            const unify = (names) => new aontu_1.Aontu().generate((0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
                'main:kit:entity:note:op:create:' + JSON.stringify({
                name: 'create',
                points: [{
                        m: 'POST', o: '/notes', s: [{ lit: 'notes' }], ...(undefined === names ? {} : { [key]: names }),
                    }],
            })).main.kit.entity.note.op.create.points[0];
            node_assert_1.default.deepStrictEqual(unify(['text', 'title'])[key], ['text', 'title']);
            node_assert_1.default.strictEqual(unify(false)[key], false);
            node_assert_1.default.ok(!(key in unify(undefined)));
            node_assert_1.default.ok(!(key in unify([])));
            node_assert_1.default.throws(() => unify(true), new RegExp(key));
            node_assert_1.default.throws(() => unify([1]), new RegExp(key));
        });
    }
    (0, node_test_1.test)('a point says with a flag that its operation declares no request body', () => {
        const unify = (nb) => new aontu_1.Aontu().generate((0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n' +
            'main:kit:entity:thing:op:create:' + JSON.stringify({
            name: 'create',
            points: [{ m: 'POST', o: '/things', s: [{ lit: 'things' }], nb }],
        })).main.kit.entity.thing.op.create.points[0];
        node_assert_1.default.strictEqual(unify(true).nb, true);
        node_assert_1.default.throws(() => unify('yes'), /nb/);
    });
    (0, node_test_1.test)('entity-field alias uses compact keys and defaults activation', () => {
        const fields = {
            id: { n: 'id', h: 'Id', r: true, t: '`$STRING`' },
            secret: { n: 'secret', h: 'Secret', r: false, t: '`$STRING`', a: false,
                sh: 'A secret.', ro: true, wo: true, de: true, fo: 'password' },
            ref: { n: 'ref', h: 'Ref', r: false, t: '`$STRING`', syn: true },
        };
        const schema = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', 'apidef.aontu'), 'utf8') + '\n';
        const source = schema + 'main:kit:entity:widget:fields:' + JSON.stringify(fields);
        const model = new aontu_1.Aontu().generate(source);
        node_assert_1.default.deepStrictEqual(model.main.kit.entity.widget.fields, { id: { ...fields.id, a: true }, secret: fields.secret, ref: { ...fields.ref, a: true } });
        node_assert_1.default.throws(() => new aontu_1.Aontu().generate(schema + 'main:kit:entity:widget:fields:' +
            JSON.stringify({ ref: { ...fields.ref, syn: 'yes' } })));
    });
    for (const file of MODEL_FILES) {
        (0, node_test_1.test)(`ts/model/${file} matches canonical model/${file}`, () => {
            const canonical = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', file), 'utf8');
            const tsMirror = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'ts', 'model', file), 'utf8');
            node_assert_1.default.strictEqual(tsMirror, canonical, `ts/model/${file} drifted from model/${file} — run: make sync-model`);
        });
        (0, node_test_1.test)(`go/model/${file} matches canonical model/${file}`, () => {
            const canonical = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'model', file), 'utf8');
            const goMirror = (0, node_fs_1.readFileSync)(node_path_1.default.join(REPO, 'go', 'model', file), 'utf8');
            node_assert_1.default.strictEqual(goMirror, canonical, `go/model/${file} drifted from model/${file} — run: make sync-model`);
        });
    }
});
//# sourceMappingURL=model-mirror.test.js.map