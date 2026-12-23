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
// A record an envelope holds as a union beside null, as FastAPI writes an
// optional one, gives the entity the fields the plain reference gives.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const apidef_1 = require("../dist/apidef");
const DEF = 'nullable-record-def.json';
const FIELDS = {
    id: { t: '`$STRING`', r: true },
    summary: { t: '`$STRING`', r: true },
    text: { t: '`$STRING`', r: false, op: { create: { req: true, type: '`$STRING`' } } },
    words_saved: { t: '`$INTEGER`', r: true },
};
const staged = [];
// A failed build writes apidef-warnings.txt to the working directory, so the
// run works from its own project.
async function entities() {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-nullable-record-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', DEF), Path.join(dir, 'def', DEF));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n');
    const cwd = process.cwd();
    process.chdir(dir);
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await run({ name: 'nullable-record', def: DEF }, {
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
        return bres.apimodel.main.kit.entity;
    }
    finally {
        process.chdir(cwd);
    }
}
function fields(ent) {
    return Object.fromEntries(Object.values(ent.fields).map((field) => [field.n, { t: field.t, r: field.r, ...(null == field.op ? {} : { op: field.op }) }]));
}
(0, node_test_1.describe)('nullable-record', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.test)('a record beside null gives the fields of a plain reference', async () => {
        const ents = await entities();
        node_assert_1.default.deepStrictEqual(fields(ents.digest), FIELDS);
        node_assert_1.default.deepStrictEqual(fields(ents.summary), FIELDS);
        node_assert_1.default.deepStrictEqual(fields(ents.abstract), FIELDS);
    });
});
//# sourceMappingURL=nullable-record.test.js.map