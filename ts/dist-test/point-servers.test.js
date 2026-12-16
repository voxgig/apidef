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
// The servers an operation, or its path item, declares for itself, recorded on
// each of its points. The Go suite builds the same definitions against the same
// expectation, ts/test/point-servers.json.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const EXPECTED = JSON.parse(Fs.readFileSync(Path.join(__dirname, '..', 'test', 'point-servers.json'), 'utf8'));
const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
const staged = [];
// A build that warns writes apidef-warnings.txt to the working directory, so
// each run works from its own project.
async function build(def, write = false) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-point-servers-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n');
    const cwd = process.cwd();
    process.chdir(dir);
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await run({ name: 'point-servers', def }, {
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
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        return { ...bres, folder };
    }
    finally {
        process.chdir(cwd);
    }
}
// Each point, keyed by entity, operation and route, to its servers or null.
function servers(entities) {
    const out = {};
    for (const ename of Object.keys(entities).sort()) {
        for (const opname of Object.keys(entities[ename].op ?? {}).sort()) {
            for (const point of entities[ename].op[opname].points) {
                out[ename + '.' + opname + ' ' + point.m + ' ' + point.o] = point.sv ?? null;
            }
        }
    }
    return out;
}
function notes(bres) {
    return bres.ctx.warn.history.map((entry) => entry.note);
}
(0, node_test_1.describe)('point-servers', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    for (const kind of ['openapi', 'swagger']) {
        (0, node_test_1.test)(kind + ' points carry the servers their definition declares for them', async () => {
            const want = EXPECTED[kind];
            const bres = await build(want.def);
            const kit = bres.apimodel.main.kit;
            node_assert_1.default.deepStrictEqual(servers(kit.entity), want.points);
            node_assert_1.default.deepStrictEqual(kit.info.servers, want.servers);
            node_assert_1.default.deepStrictEqual(notes(bres), want.warnings);
        });
    }
    (0, node_test_1.test)('the written model reads back the same servers', async () => {
        const bres = await build(EXPECTED.openapi.def, true);
        const read = {};
        for (const ename of Object.keys(bres.apimodel.main.kit.entity)) {
            const text = Fs.readFileSync(Path.join(bres.folder, 'entity', ename + '.aontu'), 'utf8');
            read[ename] = new aontu_1.Aontu().generate(SCHEMA + '\n' + text).main.kit.entity[ename];
        }
        node_assert_1.default.deepStrictEqual(servers(read), EXPECTED.openapi.points);
    });
    (0, node_test_1.test)('the model schema refuses servers of another shape', async () => {
        const bres = await build(EXPECTED.openapi.def);
        const file = bres.apimodel.main.kit.entity.file;
        const unify = (sv) => {
            const entity = structuredClone(file);
            entity.op.load.points[0].sv = sv;
            return new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: entity: file: ' + JSON.stringify(entity));
        };
        node_assert_1.default.deepStrictEqual(unify(file.op.load.points[0].sv).main.kit.entity.file.op.load.points[0].sv, EXPECTED.openapi.points['file.load GET /files/{file_id}']);
        node_assert_1.default.throws(() => unify([{ url: 1 }]), /points\.0\.sv\.0\.url/);
        node_assert_1.default.throws(() => unify({ url: 'https://upload.example.com' }), /points\.0\.sv/);
    });
});
//# sourceMappingURL=point-servers.test.js.map