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
// What public definitions, taken as published, say about the credential each
// operation needs. ts/test/authshape/README.md names their sources.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const util_1 = require("@voxgig/util");
const apidef_1 = require("../dist/apidef");
const FIXTURES = Path.join(__dirname, '..', 'test', 'authshape');
const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
const SILENT = (0, util_1.Pino)({ level: 'silent' });
const counts = (required, optional, none, unspecified) => ({ required, optional, none, unspecified });
const SHAPES = [
    {
        def: 'no-scheme.random-fox.json',
        routes: { 'GET /floof': 'none' },
        counts: counts(0, 0, 1, 0),
        auth: false,
    },
    {
        def: 'optional-key.agifyio.json',
        routes: { 'GET /': 'unspecified' },
        counts: counts(0, 0, 0, 1),
    },
    {
        def: 'mixed.ip-intelligence.json',
        routes: { 'GET /api/{ip}': 'optional', 'GET /api/usage': 'required' },
        counts: counts(1, 1, 0, 0),
    },
    {
        def: 'all-required.hq-live-sports.json',
        routes: { 'GET /api/v1/{sport}/{feature}': 'required' },
        counts: counts(1, 0, 0, 0),
    },
];
const staged = [];
function stage(def, guide) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-authshape-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(FIXTURES, def), Path.join(dir, 'def', def));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide);
    return folder;
}
// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(def, guide = '') {
    const folder = stage(def, guide);
    const cwd = process.cwd();
    process.chdir(Path.dirname(folder));
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await run({ name: def.replace(/\.json$/, ''), def }, {
            log: SILENT,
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
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        return bres;
    }
    finally {
        process.chdir(cwd);
    }
}
function points(apimodel) {
    const out = {};
    for (const entity of Object.values(apimodel.main.kit.entity)) {
        for (const op of Object.values(entity.op ?? {})) {
            for (const point of op.points) {
                (out[point.co.id] ??= []).push(point.cr);
            }
        }
    }
    return out;
}
// The model in memory names its links and area, and the file builder writes
// the paths the schema reads.
function schemaKit(apimodel) {
    const entity = Object.fromEntries(Object.entries(apimodel.main.kit.entity)
        .map(([name, ent]) => [name, { ...ent, relations: undefined }]));
    return JSON.stringify({ info: apimodel.main.kit.info, entity });
}
function eachRoute(routes) {
    return Object.fromEntries(Object.entries(routes).map(([route, cr]) => [route, [cr]]));
}
(0, node_test_1.describe)('authshape', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    for (const shape of SHAPES) {
        (0, node_test_1.test)(shape.def, async () => {
            const { apimodel } = await build(shape.def);
            const info = apimodel.main.kit.info;
            node_assert_1.default.deepStrictEqual(points(apimodel), eachRoute(shape.routes));
            node_assert_1.default.deepStrictEqual(info.credential, shape.counts);
            node_assert_1.default.strictEqual(info.auth, shape.auth);
            const read = new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: ' + schemaKit(apimodel));
            node_assert_1.default.deepStrictEqual(read.main.kit.info.credential, shape.counts);
            node_assert_1.default.deepStrictEqual(points(read), eachRoute(shape.routes));
        });
    }
    (0, node_test_1.test)('a guide scheme over a definition that declares none says nothing per operation', async () => {
        const { apimodel } = await build('no-scheme.random-fox.json', "guide: security: token: { type: 'http' }\n");
        const info = apimodel.main.kit.info;
        node_assert_1.default.deepStrictEqual(points(apimodel), { 'GET /floof': ['unspecified'] });
        node_assert_1.default.deepStrictEqual(info.credential, counts(0, 0, 0, 1));
        node_assert_1.default.strictEqual(info.auth, undefined);
        node_assert_1.default.deepStrictEqual(info.scheme, {
            token: { type: 'http', in: 'header', name: 'Authorization', prefix: 'Bearer' },
        });
        node_assert_1.default.deepStrictEqual(info.requirement, [['token']]);
    });
    (0, node_test_1.test)('the model schema refuses any other value', async () => {
        const { apimodel } = await build('mixed.ip-intelligence.json');
        const src = schemaKit(apimodel);
        for (const [wrong, path] of [
            [src.replace(/"cr":"[a-z]+"/g, '"cr":"maybe"'), /\.cr\b/],
            [src.replace('"none":0', '"none":"0"'), /info\.credential\.none/],
        ]) {
            node_assert_1.default.notStrictEqual(wrong, src);
            node_assert_1.default.throws(() => new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: ' + wrong), path);
        }
    });
    (0, node_test_1.test)('a guide scheme the guide also lists for the operation is required there', async () => {
        const { apimodel } = await build('no-scheme.random-fox.json', "guide: security: token: { type: 'http' }\n" +
            'guide: entity: floof: path: "/floof": op: load: contract: security: [ { token: [] } ]\n');
        node_assert_1.default.deepStrictEqual(points(apimodel), { 'GET /floof': ['required'] });
        node_assert_1.default.deepStrictEqual(apimodel.main.kit.info.credential, counts(1, 0, 0, 0));
    });
});
//# sourceMappingURL=authshape.test.js.map