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
// A security scheme and servers the definition does not declare, written in
// the guide and recorded in the model. The definition is shaped like
// PayConex's: Basic alone, on one server, while the API signs with HMAC in
// production and takes Basic only on its certification server.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const aontu_1 = require("aontu");
const apidef_1 = require("../dist/apidef");
const top_1 = require("../dist/transform/top");
const DEF = 'hmac-guide-def.json';
const PAYCONEX_GUIDE = [
    "guide: security: hmac: { type: 'hmac', primary: true }",
    "guide: server: prod: { url: 'https://api.payconex.net/', scheme: 'hmac' }",
    "guide: server: cert: { url: 'https://api-cert.payconex.net', scheme: 'basicAuth' }",
    '',
].join('\n');
const HMAC = {
    header: 'authorization',
    value: 'Hmac id="{id}", nonce="{nonce}", timestamp="{timestamp}", response="{signature}"',
    sign: '{method} {path}\n{nonce}\n{timestamp}\n\n{bodyhash}',
    digest: 'sha256',
    key: 'utf8',
    output: 'hex',
    body: { digest: 'sha256', output: 'hex' },
    nonce: { bytes: 32, output: 'hex' },
    time: 'unix',
    path: 'path',
};
const BASIC = {
    type: 'http', http: 'basic', in: 'header', name: 'Authorization', prefix: 'Basic',
};
const TOKENS = 'method, path, query, host, contenttype, nonce, timestamp, bodyhash, id and signature';
const SCHEMA = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
const staged = [];
function stage(guide) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-hmac-guide-'));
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
async function build(guide, write = false) {
    const folder = stage(guide);
    const cwd = process.cwd();
    process.chdir(Path.dirname(folder));
    try {
        const run = await apidef_1.ApiDef.makeBuild({ folder });
        const bres = await run({ name: 'hmac-guide', def: DEF }, {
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
    finally {
        process.chdir(cwd);
    }
}
function messages(bres) {
    return bres.err.errs().map((err) => err.message);
}
(0, node_test_1.describe)('hmac-guide', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    (0, node_test_1.test)('the guide declares the scheme and servers the definition omits', async () => {
        const bres = await build(PAYCONEX_GUIDE);
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        const info = bres.apimodel.main.kit.info;
        node_assert_1.default.deepStrictEqual(info.scheme, { hmac: { type: 'hmac', hmac: HMAC }, basicAuth: BASIC });
        node_assert_1.default.deepStrictEqual(info.requirement, [['hmac'], ['basicAuth']]);
        node_assert_1.default.deepStrictEqual(info.servers, [
            { url: 'https://api.payconex.net/', name: 'prod', scheme: 'hmac' },
            { url: 'https://api-cert.payconex.net', name: 'cert', scheme: 'basicAuth' },
        ]);
        node_assert_1.default.strictEqual(info.auth, undefined);
        node_assert_1.default.deepStrictEqual(Object.keys(bres.apimodel.main.kit.entity), ['payment']);
    });
    (0, node_test_1.test)('the model schema declares what the guide adds', async () => {
        const info = (await build(PAYCONEX_GUIDE)).apimodel.main.kit.info;
        const unified = new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: info: ' + JSON.stringify(info));
        node_assert_1.default.deepStrictEqual(unified.main.kit.info.scheme, info.scheme);
        node_assert_1.default.deepStrictEqual(unified.main.kit.info.requirement, info.requirement);
        node_assert_1.default.deepStrictEqual(unified.main.kit.info.servers, info.servers);
        const wrong = { ...info.scheme, hmac: { type: 'hmac', hmac: { ...HMAC, digest: 'md5' } } };
        node_assert_1.default.throws(() => new aontu_1.Aontu().generate(SCHEMA + '\nmain: kit: info: scheme: ' + JSON.stringify(wrong)), /hmac\.digest/);
    });
    (0, node_test_1.test)('the written model reads back the same scheme and servers', async () => {
        const bres = await build(PAYCONEX_GUIDE, true);
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        const text = Fs.readFileSync(Path.join(bres.folder, 'api', 'api-info.aontu'), 'utf8');
        const read = new aontu_1.Aontu().generate(SCHEMA + '\n' + text).main.kit.info;
        node_assert_1.default.deepStrictEqual(read.scheme, bres.apimodel.main.kit.info.scheme);
        node_assert_1.default.deepStrictEqual(read.requirement, bres.apimodel.main.kit.info.requirement);
        node_assert_1.default.deepStrictEqual(read.servers, bres.apimodel.main.kit.info.servers);
        node_assert_1.default.strictEqual(read.scheme.hmac.hmac.sign, HMAC.sign);
    });
    (0, node_test_1.test)('an hmac block in the guide keeps the defaults it does not replace', async () => {
        const bres = await build(PAYCONEX_GUIDE +
            "guide: security: hmac: hmac: { digest: 'sha512', path: 'path+query', nonce: bytes: 16 }\n");
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.scheme.hmac.hmac, {
            ...HMAC, digest: 'sha512', path: 'path+query', nonce: { bytes: 16, output: 'hex' },
        });
    });
    (0, node_test_1.test)('without a guide section the definition keeps its own scheme and server', async () => {
        const bres = await build('');
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.scheme, { basicAuth: BASIC });
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.requirement, [['basicAuth']]);
        node_assert_1.default.deepStrictEqual(bres.apimodel.main.kit.info.servers, [{ url: 'https://api.payconex.net/' }]);
    });
    (0, node_test_1.test)('an unknown template token fails the guide stage', async () => {
        const bres = await build(PAYCONEX_GUIDE +
            "guide: security: hmac: hmac: sign: '{method} {url}\\n{nonce}'\n");
        node_assert_1.default.strictEqual(bres.ok, false);
        node_assert_1.default.deepStrictEqual(bres.steps, ['parse']);
        node_assert_1.default.deepStrictEqual(messages(bres), [
            '@voxgig/apidef: guide: security scheme `hmac`: hmac.sign names the unknown token {url};' +
                ' the tokens are ' + TOKENS,
        ]);
        node_assert_1.default.match(String(bres.err.message), /^SUMMARY \(1 errors\): /);
    });
    (0, node_test_1.test)('a server naming a scheme nobody declares fails the guide stage', async () => {
        const bres = await build(PAYCONEX_GUIDE +
            "guide: server: sandbox: { url: 'https://sandbox.payconex.net', scheme: 'basic' }\n");
        node_assert_1.default.strictEqual(bres.ok, false);
        node_assert_1.default.deepStrictEqual(messages(bres), [
            '@voxgig/apidef: guide: server `sandbox`: scheme `basic` is not a security scheme' +
                ' the definition or the guide declares',
        ]);
    });
    (0, node_test_1.test)('a server may name a set of schemes, joined by +', async () => {
        const bres = await build(PAYCONEX_GUIDE +
            "guide: server: sandbox: { url: 'https://sandbox.payconex.net', scheme: 'hmac+basicAuth' }\n");
        node_assert_1.default.strictEqual(bres.ok, true, String(bres.err?.message));
        const info = bres.apimodel.main.kit.info;
        node_assert_1.default.strictEqual(info.servers[2].scheme, 'hmac+basicAuth');
        node_assert_1.default.deepStrictEqual(info.requirement, [['hmac'], ['basicAuth']]);
    });
    (0, node_test_1.test)('a value outside the guide schema fails as aontu reports it', async () => {
        for (const [line, path] of [
            ["guide: security: hmac: hmac: digest: 'md5'\n", '$.guide.security.hmac.hmac.digest'],
            ["guide: security: other: type: 'hamc'\n", '$.guide.security.other.type'],
        ]) {
            const bres = await build(PAYCONEX_GUIDE + line);
            node_assert_1.default.strictEqual(bres.ok, false);
            node_assert_1.default.ok(String(bres.err.message).includes(path), bres.err.message);
            node_assert_1.default.deepStrictEqual(bres.err.errs()[0].errs().map((err) => err.why), ['empty']);
        }
    });
    // A GraphQL schema declares no scheme: the auth option stands in for the
    // definition's, and a guide scheme still secures an API the option calls public.
    (0, node_test_1.test)('a GraphQL build merges the guide scheme with the auth option', async () => {
        const info = async (auth, guide) => {
            const apimodel = { main: { kit: {} } };
            await (0, top_1.topTransform)({
                apimodel,
                def: { graphql: true, info: {}, servers: [{ url: 'https://api.example.com/graphql' }] },
                opts: { auth },
                guide,
                warn: () => undefined,
            });
            return apimodel.main.kit.info;
        };
        const key = { type: 'apiKey', in: 'header', name: 'Authorization', prefix: '' };
        const guide = { security: { hmac: { type: 'hmac', primary: true, hmac: HMAC } } };
        const merged = await info({}, guide);
        node_assert_1.default.deepStrictEqual(merged.scheme, { hmac: { type: 'hmac', hmac: HMAC }, apikey: key });
        node_assert_1.default.deepStrictEqual(merged.requirement, [['hmac'], ['apikey']]);
        const open = await info({ active: false }, guide);
        node_assert_1.default.deepStrictEqual(open.scheme, { hmac: { type: 'hmac', hmac: HMAC } });
        node_assert_1.default.deepStrictEqual(open.requirement, [['hmac']]);
        node_assert_1.default.strictEqual(open.auth, undefined);
        node_assert_1.default.strictEqual((await info({ active: false }, {})).auth, false);
    });
});
//# sourceMappingURL=hmac-guide.test.js.map