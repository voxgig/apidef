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
// The links to a file an operation's answer hands out, from the definition to
// the model. The Go suite builds the same definition against the same
// expectation, ts/test/file-link.json.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const EXPECTED = JSON.parse(Fs.readFileSync(Path.join(__dirname, '..', 'test', 'file-link.json'), 'utf8'));
const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
const staged = [];
async function build(guide, write = false) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-file-link-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', EXPECTED.def), Path.join(dir, 'def', EXPECTED.def));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n\n' + guide);
    const run = await apidef_1.ApiDef.makeBuild({ folder });
    const bres = await run({ name: 'file-link', def: EXPECTED.def }, {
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
    }, {});
    return { ...bres, folder };
}
// Each point, keyed by entity, operation and route, to its file facts or null.
function facts(entities) {
    const out = {};
    for (const ename of Object.keys(entities).sort()) {
        for (const opname of Object.keys(entities[ename].op ?? {}).sort()) {
            for (const point of entities[ename].op[opname].points) {
                out[ename + '.' + opname + ' ' + point.m + ' ' + point.o] = point.bn ?? null;
            }
        }
    }
    return out;
}
(0, node_test_1.describe)('file-link', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    for (const one of EXPECTED.cases) {
        (0, node_test_1.test)(one.name, async () => {
            const bres = await build(one.guide);
            node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
            node_assert_1.default.deepStrictEqual(facts(bres.apimodel.main.kit.entity), one.points);
        });
    }
    for (const one of EXPECTED.refused) {
        (0, node_test_1.test)(one.name, async () => {
            const bres = await build(one.guide);
            node_assert_1.default.strictEqual(bres.ok, false);
            node_assert_1.default.deepStrictEqual(bres.err.errs().map((err) => err.message), [one.error]);
        });
    }
    for (const one of EXPECTED.warned) {
        (0, node_test_1.test)(one.name, async () => {
            const bres = await build(one.guide);
            node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
            const notes = bres.ctx.warn.history.map((entry) => entry.note);
            node_assert_1.default.deepStrictEqual(notes.filter((note) => note.startsWith('Link ')), one.notes);
        });
    }
    (0, node_test_1.test)('the guide says what the definition shows', async () => {
        const bres = await build('');
        const lines = Fs.readFileSync(Path.join(bres.folder, 'guide', 'base-guide.aontu'), 'utf8').split('\n');
        node_assert_1.default.deepStrictEqual(EXPECTED.guide.filter((line) => !lines.includes(line)), []);
    });
    (0, node_test_1.test)('the written model reads back the same links', async () => {
        for (const one of EXPECTED.cases) {
            const bres = await build(one.guide, true);
            const read = {};
            for (const ename of Object.keys(bres.apimodel.main.kit.entity)) {
                const text = Fs.readFileSync(Path.join(bres.folder, 'entity', ename + '.aontu'), 'utf8');
                read[ename] = new aontu_1.Aontu().generate(SCHEMA + '\n' + text).main.kit.entity[ename];
            }
            node_assert_1.default.deepStrictEqual(facts(read), one.points, one.name);
        }
    });
    (0, node_test_1.test)('the model schema refuses a link of another shape', async () => {
        const bres = await build('');
        const report = bres.apimodel.main.kit.entity.report;
        const unify = (link) => {
            const entity = structuredClone(report);
            entity.op.load.points[0].bn.link = link;
            return new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: entity: report: ' + JSON.stringify(entity));
        };
        node_assert_1.default.doesNotThrow(() => unify(report.op.load.points[0].bn.link));
        node_assert_1.default.throws(() => unify([{ url: 'download_url', slot: '', dir: 'both' }]), /points\.0\.bn\.link\.0\.dir/);
        node_assert_1.default.throws(() => unify({ url: 'download_url', slot: '', dir: 'read' }), /points\.0\.bn\.link/);
        node_assert_1.default.throws(() => unify([{ url: 'url', slot: '', dir: 'write', send: { file: true } }]), /points\.0\.bn\.link\.0\.send\.file/);
    });
});
//# sourceMappingURL=file-link.test.js.map