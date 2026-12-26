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
// A header parameter that carries an apiKey scheme's credential is no argument
// of a point the scheme can call, whether the definition or the guide declares
// the scheme. A point whose own list names only another scheme keeps it.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const apidef_1 = require("../dist/apidef");
const GUIDE_SCHEME = "guide: security: apikey: { type: 'apiKey', in: 'header', name: 'X-API-Key', primary: true }\n";
const GUIDE_OTHER = GUIDE_SCHEME +
    "guide: security: bearer: { type: 'http', scheme: 'bearer' }\nguide: require: [{ bearer: [] }]\n";
const IGNORED = (route) => 'header parameter `X-API-Key` of ' + route +
    ' ignored: scheme `apikey` sends the credential in it';
const staged = [];
// A failed build writes apidef-warnings.txt to the working directory, so each
// run works from its own project.
async function build(def, guide) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-apikey-header-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(__dirname, '..', 'test', 'def', def), Path.join(dir, 'def', def));
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide);
    const cwd = process.cwd();
    process.chdir(dir);
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await run({ name: 'apikey-header', def }, {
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
// Each point's header arguments, selection and credential, keyed `METHOD path`.
function points(bres) {
    const out = {};
    for (const ent of Object.values(bres.apimodel.main.kit.entity)) {
        for (const op of Object.values(ent.op)) {
            for (const point of op.points) {
                out[point.m + ' ' + point.o] = {
                    header: (point.g?.header ?? []).map((arg) => arg.or),
                    exist: point.q?.exist ?? [],
                    action: point.q?.$action ?? null,
                    cr: point.cr,
                };
            }
        }
    }
    return out;
}
function notes(bres) {
    return bres.ctx.warn.history.map((warning) => warning.note)
        .filter((note) => note.startsWith('header parameter'));
}
(0, node_test_1.describe)('apikey-header', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.test)('the definition declares the scheme', async () => {
        const bres = await build('apikey-header-def.json', '');
        node_assert_1.default.deepStrictEqual(points(bres), {
            'POST /summaries': { header: [], exist: [], action: null, cr: 'required' },
            'POST /summaries/batch': { header: [], exist: [], action: 'batch', cr: 'required' },
            'GET /summaries/{id}': {
                header: ['x-api-key'], exist: ['id', 'x-api-key'], action: null, cr: 'required',
            },
        });
        node_assert_1.default.deepStrictEqual(notes(bres), [IGNORED('POST /summaries'), IGNORED('POST /summaries/batch')]);
    });
    (0, node_test_1.test)('the guide declares the scheme', async () => {
        const bres = await build('apikey-header-guide-def.json', GUIDE_SCHEME);
        node_assert_1.default.deepStrictEqual(points(bres), {
            'POST /summaries': { header: [], exist: [], action: null, cr: 'unspecified' },
            'POST /summaries/batch': { header: [], exist: [], action: 'batch', cr: 'unspecified' },
        });
        node_assert_1.default.deepStrictEqual(notes(bres), [IGNORED('POST /summaries'), IGNORED('POST /summaries/batch')]);
    });
    (0, node_test_1.test)('the guide requires another scheme, so the header stays an argument', async () => {
        const bres = await build('apikey-header-guide-def.json', GUIDE_OTHER);
        node_assert_1.default.deepStrictEqual(points(bres), {
            'POST /summaries': { header: ['X-API-Key'], exist: ['X-API-Key'], action: null, cr: 'required' },
            'POST /summaries/batch': {
                header: ['X-API-Key'], exist: ['X-API-Key'], action: 'batch', cr: 'required',
            },
        });
        node_assert_1.default.deepStrictEqual(notes(bres), []);
    });
    (0, node_test_1.test)('with no scheme the header stays an argument', async () => {
        const bres = await build('apikey-header-guide-def.json', '');
        node_assert_1.default.deepStrictEqual(points(bres), {
            'POST /summaries': { header: ['X-API-Key'], exist: ['X-API-Key'], action: null, cr: 'none' },
            'POST /summaries/batch': {
                header: ['X-API-Key'], exist: ['X-API-Key'], action: 'batch', cr: 'none',
            },
        });
        node_assert_1.default.deepStrictEqual(notes(bres), []);
    });
});
//# sourceMappingURL=apikey-header.test.js.map