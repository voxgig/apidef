"use strict";
/* Copyright (c) 2026 Voxgig Ltd, MIT License */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const util_1 = require("@voxgig/util");
const apidef_1 = require("../dist/apidef");
const DEF = 'leave-out-def.json';
const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
const DEPRECATED = 'guide: leave: deprecated: true\n';
const INTERNAL = 'guide: leave: internal: true\n';
const CREDENTIAL = "guide: leave: credential: except: [ 'token' ]\n";
const ALL = DEPRECATED + INTERNAL + CREDENTIAL;
const EVERY = {
    audit: { list: ['GET /audits'] },
    gadget: { list: ['GET /gadgets'], load: ['GET /gadgets/{id}'] },
    note: { load: ['GET /notes/{id}'] },
    owner: { load: ['GET /owners/{id}'] },
    secret: { list: ['GET /secrets'], load: ['GET /secrets/{id}'] },
    widget: {
        create: ['POST /widgets'],
        list: ['GET /owners/{owner_id}/widgets', 'GET /widgets'],
        load: ['GET /widgets/{id}'],
        remove: ['DELETE /widgets/{id}'],
        update: ['PUT /widgets/{id}'],
    },
};
const WIDGET_LIST = { list: ['GET /widgets'] };
const staged = [];
function stage(guide) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-leave-out-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide);
    return folder;
}
// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(guide) {
    const folder = stage(guide);
    const logs = [];
    const log = (0, util_1.Pino)({ level: 'info' }, { write: (line) => logs.push(JSON.parse(line)) });
    const cwd = process.cwd();
    process.chdir(Path.dirname(folder));
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await run({ name: 'leave-out', def: DEF }, {
            log,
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
        }, {});
        const base = Fs.readFileSync(Path.join(folder, 'guide', 'base-guide.aontu'), 'utf8');
        return { ...bres, base, logs: logs.filter((line) => 'leave' === line.point) };
    }
    finally {
        process.chdir(cwd);
    }
}
// Each entity's operations, by the routes their points send.
function routes(bres) {
    node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
    return Object.fromEntries(Object.entries(bres.apimodel.main.kit.entity)
        .map(([name, entity]) => [name, Object.fromEntries(Object.entries(entity.op ?? {}).map(([opname, op]) => [opname, op.points.map((point) => point.m + ' ' + point.o)]))]));
}
function messages(bres) {
    return bres.err.errs().map((err) => err.message);
}
(0, node_test_1.describe)('leave-out', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.test)('no switch leaves the build as it was', async () => {
        const bres = await build('');
        node_assert_1.default.deepStrictEqual(routes(bres), EVERY);
        node_assert_1.default.strictEqual(bres.apimodel.main.kit.info.leave, undefined);
        node_assert_1.default.ok(!/active|Left out/.test(bres.base), bres.base);
        node_assert_1.default.deepStrictEqual(bres.logs, []);
    });
    (0, node_test_1.test)('deprecated', async () => {
        const bres = await build(DEPRECATED);
        const { audit, gadget, ...rest } = EVERY;
        const { update, ...widget } = EVERY.widget;
        node_assert_1.default.deepStrictEqual(routes(bres), { ...rest, widget: { ...widget, ...WIDGET_LIST } });
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.leave, { deprecated: 5 });
    });
    (0, node_test_1.test)('internal', async () => {
        const bres = await build(INTERNAL);
        const { audit, ...rest } = EVERY;
        const { remove, ...widget } = EVERY.widget;
        node_assert_1.default.deepStrictEqual(routes(bres), { ...rest, widget });
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.leave, { internal: 2 });
    });
    (0, node_test_1.test)('credential', async () => {
        const bres = await build(CREDENTIAL);
        const { secret, ...rest } = EVERY;
        node_assert_1.default.deepStrictEqual(routes(bres), rest);
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.leave, { credential: 2 });
    });
    (0, node_test_1.test)('all three', async () => {
        const bres = await build(ALL);
        node_assert_1.default.deepStrictEqual(routes(bres), {
            note: EVERY.note,
            owner: EVERY.owner,
            widget: { create: EVERY.widget.create, load: EVERY.widget.load, ...WIDGET_LIST },
        });
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.leave, { deprecated: 5, internal: 2, credential: 2 });
        node_assert_1.default.deepStrictEqual(bres.logs.map((line) => [line.note, line.counts]), [['deprecated=5 internal=2 credential=2', { deprecated: 5, internal: 2, credential: 2 }]]);
    });
    (0, node_test_1.test)('the base guide marks the operation, the path and the entity', async () => {
        const { base } = await build(ALL);
        for (const lines of [
            [
                '  entity: audit: {',
                '    # Left out by guide: leave (deprecated, internal). Set `active: true` here,' +
                    ' and on each path and operation wanted, in guide.aontu to generate it.',
                '    active: *false',
                '    path: "/audits": {',
                '      # Left out by guide: leave (deprecated, internal). Set `active: true` here,' +
                    ' and on each operation wanted, in guide.aontu to generate it.',
                '      active: *false',
                '      # Left out by guide: leave (deprecated, internal). Set `active: true` on it' +
                    ' in guide.aontu to generate it.',
                '      op: list: active: *false',
                '      op: list: method: *GET',
            ],
            [
                '  entity: widget: {',
                '    path: "/owners/{owner_id}/widgets": {',
                '      # Left out by guide: leave (deprecated). Set `active: true` here,' +
                    ' and on each operation wanted, in guide.aontu to generate it.',
                '      active: *false',
            ],
            [
                '    path: "/widgets/{id}": {',
                '      op: load: method: *GET',
                '      # Left out by guide: leave (internal). Set `active: true` on it' +
                    ' in guide.aontu to generate it.',
                '      op: remove: active: *false',
                '      op: remove: method: *DELETE',
                '      # Left out by guide: leave (deprecated). Set `active: true` on it' +
                    ' in guide.aontu to generate it.',
                '      op: update: active: *false',
                '      op: update: method: *PUT',
                '    }',
            ],
        ]) {
            node_assert_1.default.ok(base.includes(lines.join('\n')), lines[0] + '\n' + base);
        }
    });
    (0, node_test_1.test)('an operation is switched back on', async () => {
        const bres = await build(ALL +
            'guide: entity: widget: path: "/widgets/{id}": op: update: active: true\n');
        node_assert_1.default.deepStrictEqual(routes(bres).widget, { create: EVERY.widget.create, load: EVERY.widget.load, update: EVERY.widget.update,
            ...WIDGET_LIST });
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.leave, { deprecated: 5, internal: 2, credential: 2 });
    });
    (0, node_test_1.test)('an entity is switched back on with the path and operation wanted', async () => {
        const op = await build(ALL +
            'guide: entity: gadget: path: "/gadgets/{id}": op: load: active: true\n');
        node_assert_1.default.strictEqual(routes(op).gadget, undefined);
        const bres = await build(ALL +
            'guide: entity: gadget: active: true\n' +
            'guide: entity: gadget: path: "/gadgets/{id}": active: true\n' +
            'guide: entity: gadget: path: "/gadgets/{id}": op: load: active: true\n');
        node_assert_1.default.deepStrictEqual(routes(bres).gadget, { load: EVERY.gadget.load });
    });
    (0, node_test_1.test)('a held scheme the definition does not declare fails the guide', async () => {
        const bres = await build("guide: leave: credential: except: [ 'tokn', 'token' ]\n");
        node_assert_1.default.strictEqual(bres.ok, false);
        node_assert_1.default.deepStrictEqual(messages(bres), [
            '@voxgig/apidef: guide: leave: credential: scheme `tokn` is not a security scheme' +
                ' the definition or the guide declares',
        ]);
    });
    (0, node_test_1.test)('a switch is a boolean', async () => {
        const bres = await build("guide: leave: deprecated: 'yes'\n");
        node_assert_1.default.strictEqual(bres.ok, false);
    });
    (0, node_test_1.test)('the model schema declares the counts', async () => {
        const info = (await build(ALL)).apimodel.main.kit.info;
        const unified = new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: info: ' + JSON.stringify(info));
        node_assert_1.default.deepStrictEqual(unified.main.kit.info.leave, info.leave);
        node_assert_1.default.throws(() => new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: info: leave: deprecated: "5"'), /leave/);
    });
});
//# sourceMappingURL=leave-out.test.js.map