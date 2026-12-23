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
// A query, header or cookie argument keeps the name the definition declares,
// unless the guide renames it; a path parameter takes its canonical name.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const apidef_1 = require("../dist/apidef");
const DEF = 'declared-names-def.json';
const GUIDE_RENAME = 'guide: entity: item: path: "/boxes/{box_id}/items": rename: {\n' +
    '  query: { include_sources: include_source, owner_ids: owner_id }\n' +
    '  header: { "X-Request-Ids": request_id }\n' +
    '  cookie: { session_tokens: session_token }\n' +
    '}\n';
const staged = [];
// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(guide) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-declared-names-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide);
    const cwd = process.cwd();
    process.chdir(dir);
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await run({ name: 'declared-names', def: DEF }, {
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
// Each point's argument names by location, and its selection, keyed `METHOD path`.
function points(bres) {
    const out = {};
    for (const ent of Object.values(bres.apimodel.main.kit.entity)) {
        for (const op of Object.values(ent.op)) {
            for (const point of op.points) {
                const names = {};
                for (const kind of ['params', 'query', 'header', 'cookie']) {
                    if (null != point.g?.[kind]) {
                        names[kind] = point.g[kind].map((arg) => arg.n);
                    }
                }
                out[point.m + ' ' + point.o] = { ...names, exist: point.q?.exist ?? [] };
            }
        }
    }
    return out;
}
function argType(bres, name) {
    for (const ent of Object.values(bres.apimodel.main.kit.entity)) {
        for (const op of Object.values(ent.op)) {
            for (const point of op.points) {
                const arg = (point.g?.query ?? []).find((arg) => name === arg.n);
                if (null != arg) {
                    return arg.t;
                }
            }
        }
    }
}
(0, node_test_1.describe)('declared-names', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.test)('each argument keeps its declared name', async () => {
        const bres = await build('');
        node_assert_1.default.deepStrictEqual(points(bres), {
            'GET /boxes/{box_id}/items': {
                params: ['box_id'],
                query: ['include_sources', 'owner_ids', 'pageSize'],
                header: ['X-Request-Ids'],
                cookie: ['session_tokens'],
                exist: ['box_id'],
            },
            'PUT /boxes/{box_id}/items': {
                params: ['box_id'],
                query: ['parents', 'path'],
                exist: ['box_id', 'path'],
            },
            'GET /boxes/{box_id}/items/{item_id}': {
                params: ['box_id', 'id'],
                query: ['fields'],
                exist: ['box_id', 'fields', 'id'],
            },
        });
        node_assert_1.default.strictEqual(argType(bres, 'pageSize'), '`$INTEGER`');
    });
    (0, node_test_1.test)('the guide renames a query, header or cookie argument', async () => {
        const bres = await build(GUIDE_RENAME);
        node_assert_1.default.deepStrictEqual(points(bres)['GET /boxes/{box_id}/items'], {
            params: ['box_id'],
            query: ['include_source', 'owner_id', 'pageSize'],
            header: ['request_id'],
            cookie: ['session_token'],
            exist: ['box_id'],
        });
    });
});
//# sourceMappingURL=declared-names.test.js.map