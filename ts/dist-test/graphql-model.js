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
exports.DEFS = void 0;
exports.graphqlModel = graphqlModel;
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_assert_1 = __importDefault(require("node:assert"));
const util_1 = require("@voxgig/util");
const apidef_1 = require("../dist/apidef");
const DEFS = Path.join(__dirname, '..', 'test', 'def');
exports.DEFS = DEFS;
// The model of a GraphQL definition in test/def, with what a project adds to its guide.
async function graphqlModel(def, guide = '') {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-graphql-model-'));
    try {
        const folder = Path.join(dir, 'model');
        Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
        Fs.mkdirSync(Path.join(dir, 'def'));
        Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n' + guide);
        Fs.copyFileSync(Path.join(DEFS, def), Path.join(dir, 'def', def));
        const build = await apidef_1.ApiDef.makeBuild({ folder, endpoint: 'https://api.example.test/graphql' });
        const step = { parse: true, guide: true, transformers: true, builders: false, generate: false };
        const bres = await build({ name: 'graphql', def }, {
            log: (0, util_1.Pino)({ level: 'info' }, { write: () => undefined }),
            spec: { base: folder, buildargs: { apidef: { ctrl: { step } } } },
        }, {});
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        return bres.apimodel.main.kit;
    }
    finally {
        Fs.rmSync(dir, { recursive: true, force: true });
    }
}
//# sourceMappingURL=graphql-model.js.map