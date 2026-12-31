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
// Uploads in parts, from the definition to the model. The Go suite builds the
// same definitions against the same expectation, ts/test/file-parts.json.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const EXPECTED = JSON.parse(Fs.readFileSync(Path.join(__dirname, '..', 'test', 'file-parts.json'), 'utf8'));
const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
const staged = [];
async function build(defname, guide, write = false) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-file-parts-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.writeFileSync(Path.join(dir, 'def', 'parts-def.json'), JSON.stringify(EXPECTED.defs[defname]));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n\n' + guide);
    const run = await apidef_1.ApiDef.makeBuild({ folder });
    const bres = await run({ name: 'file-parts', def: 'parts-def.json' }, {
        spec: {
            base: folder,
            buildargs: {
                apidef: {
                    ctrl: { step: { parse: true, guide: true, transformers: true, builders: write, generate: write } }
                }
            }
        }
    }, {});
    return { ...bres, folder };
}
function sessions(entities) {
    return Object.fromEntries(Object.entries(entities)
        .filter(([, one]) => null != one.session).map(([name, one]) => [name, one.session]));
}
function completions(entities) {
    return Object.values(entities).flatMap((one) => Object.values(one.op ?? {}))
        .flatMap((mop) => mop.points).flatMap((point) => point.bn?.link ?? [])
        .map((link) => link.complete).filter((complete) => null != complete);
}
(0, node_test_1.describe)('file-parts', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    for (const one of EXPECTED.cases) {
        (0, node_test_1.test)(one.name, async () => {
            const bres = await build(one.def, one.guide);
            node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
            const kit = bres.apimodel.main.kit;
            node_assert_1.default.deepStrictEqual(sessions(kit.entity), one.sessions);
            node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((entry) => entry.note)
                .filter((note) => /^(Session|Link) /.test(note)), one.notes);
            if (null != one.link) {
                node_assert_1.default.deepStrictEqual(completions(kit.entity), [one.link]);
            }
            if (null != one.lines) {
                const guide = Fs.readFileSync(Path.join(bres.folder, 'guide', 'base-guide.aontu'), 'utf8');
                node_assert_1.default.deepStrictEqual(guide.split('\n').filter((line) => /^    (session: |# Not .*session)/.test(line)), one.lines);
            }
            if (null != one.files) {
                const flows = Object.values(kit.flow).filter((flow) => 'file' === flow.kind);
                node_assert_1.default.deepStrictEqual(flows.flatMap((flow) => flow.step)
                    .map((step) => [step.o, step.m ?? null, step.f ?? null]), one.files);
            }
        });
    }
    for (const one of EXPECTED.refused) {
        (0, node_test_1.test)(one.name, async () => {
            const bres = await build(one.def, one.guide);
            node_assert_1.default.strictEqual(bres.ok, false);
            node_assert_1.default.deepStrictEqual(bres.err.errs().map((err) => err.message), one.errors);
        });
    }
    (0, node_test_1.test)('the written model reads back the same sessions', async () => {
        for (const one of EXPECTED.cases) {
            const bres = await build(one.def, one.guide, true);
            const texts = Object.keys(bres.apimodel.main.kit.entity)
                .map((ename) => Fs.readFileSync(Path.join(bres.folder, 'entity', ename + '.aontu'), 'utf8'));
            const read = new aontu_1.Aontu().generate([SCHEMA, ...texts].join('\n')).main.kit.entity;
            node_assert_1.default.deepStrictEqual(sessions(read), one.sessions, one.name);
        }
    });
    (0, node_test_1.test)('the schemas refuse a session of another shape', () => {
        const guide = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'guide.aontu'), 'utf8');
        const unify = (schema, at, session) => new aontu_1.Aontu().generate(schema + '\n' + at + ': entity: upload: session: ' + JSON.stringify({ dialect: 'parts', ...session }));
        for (const [schema, at] of [[guide, 'guide'], [SCHEMA, 'main: kit']]) {
            node_assert_1.default.doesNotThrow(() => unify(schema, at, {
                part: { op: 'update', first: 0 }, complete: { op: 'create', list: 'parts', item: { tag: 'tag' } },
                size: { part: 'part_size', count: 5 },
            }));
            node_assert_1.default.doesNotThrow(() => unify(schema, at, {
                part: { op: 'update' }, complete: { op: 'create', list: 'parts', item: 'tag' }, size: { part: 1024 }
            }));
            node_assert_1.default.throws(() => unify(schema, at, { part: { op: true } }), /session\.part\.op/);
            node_assert_1.default.throws(() => unify(schema, at, { part: { op: 'update', first: '0' } }), /session\.part\.first/);
            node_assert_1.default.throws(() => unify(schema, at, { complete: { op: 'create', item: { tag: 1 } } }), /session\.complete\.item/);
            node_assert_1.default.throws(() => unify(schema, at, { held: { op: 'list', fields: { id: 1 } } }), /session\.held\.fields/);
            node_assert_1.default.throws(() => unify(schema, at, { size: { count: 'all' } }), /session\.size\.count/);
        }
    });
});
//# sourceMappingURL=file-parts.test.js.map