"use strict";
/* Copyright (c) 2024-2025 Voxgig Ltd, MIT License */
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
const utility_1 = require("../dist/utility");
const field_1 = require("../dist/transform/field");
const resolved_1 = require("../dist/resolved");
const credential_1 = require("../dist/credential");
const contract_1 = require("../dist/transform/contract");
const select_1 = require("../dist/transform/select");
const top_1 = require("../dist/transform/top");
const select_2 = require("../dist/transform/select");
const body_1 = require("../dist/transform/body");
const aontu_1 = require("aontu");
const args_1 = require("../dist/transform/args");
const file_1 = require("../dist/transform/file");
const link_1 = require("../dist/transform/link");
const entity_1 = require("../dist/transform/entity");
const operation_1 = require("../dist/transform/operation");
const parts_1 = require("../dist/transform/parts");
const relation_1 = require("../dist/transform/relation");
const top_2 = require("../dist/transform/top");
const leave_1 = require("../dist/leave");
const jostraca_1 = require("jostraca");
const graphql01_1 = require("../dist/guide/graphql01");
const heuristic01_1 = require("../dist/guide/heuristic01");
const guide_1 = require("../dist/guide/guide");
const parse_1 = require("../dist/parse");
const openapi_1 = require("@tabnas/openapi");
const refcount_1 = require("../dist/refcount");
const clean_1 = require("../dist/transform/clean");
const flowstep_1 = require("../dist/transform/flowstep");
const flow_1 = require("../dist/transform/flow");
const transform_1 = require("../dist/transform");
const SHARED_TSV_DIR = Path.join(__dirname, '..', '..', 'test');
const TS_ONLY_TSV_DIR = Path.join(__dirname, '..', 'test');
function loadTsv(name, dir = SHARED_TSV_DIR) {
    const filepath = Path.join(dir, name + '.tsv');
    const text = Fs.readFileSync(filepath, 'utf8');
    const lines = text.split(/\r?\n/).filter(line => line.trim() !== '');
    const headers = lines[0].split('\t');
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split('\t');
        const row = {};
        for (let j = 0; j < headers.length; j++) {
            row[headers[j]] = cols[j] ?? '';
        }
        rows.push(row);
    }
    return rows;
}
(0, node_test_1.describe)('tsv-name-parts', () => {
    const rows = loadTsv('name-parts');
    for (const row of rows) {
        (0, node_test_1.test)(`snakify("${row.input}") => "${row.snakify}"`, () => {
            node_assert_1.default.deepStrictEqual((0, jostraca_1.snakify)(row.input), row.snakify);
        });
        (0, node_test_1.test)(`camelify("${row.input}") => "${row.camelify}"`, () => {
            node_assert_1.default.deepStrictEqual((0, jostraca_1.camelify)(row.input), row.camelify);
        });
        (0, node_test_1.test)(`kebabify("${row.input}") => "${row.kebabify}"`, () => {
            node_assert_1.default.deepStrictEqual((0, jostraca_1.kebabify)(row.input), row.kebabify);
        });
    }
});
(0, node_test_1.describe)('tsv-validator-union', () => {
    for (const row of loadTsv('validator-declared-union')) {
        (0, node_test_1.test)('declared union: ' + row.input, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.validator)(JSON.parse(row.input)), JSON.parse(row.expected));
        });
    }
    const CASES = [
        [['string', 'null'], ['`$ONE`', ['`$STRING`', '`$NULL`']]],
        [['integer', 'null', 'boolean'], ['`$ONE`', ['`$INTEGER`', '`$NULL`', '`$BOOLEAN`']]],
        [[], ['`$ONE`', []]],
        ['string', '`$STRING`'],
        [undefined, '`$ANY`'],
    ];
    for (const [input, expected] of CASES) {
        (0, node_test_1.test)(`validator(${JSON.stringify(input)})`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.validator)(input), expected);
        });
    }
});
(0, node_test_1.describe)('tsv-depluralize', () => {
    const rows = loadTsv('depluralize');
    for (const row of rows) {
        (0, node_test_1.test)(`depluralize("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.depluralize)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-pluralize', () => {
    const rows = loadTsv('pluralize');
    for (const row of rows) {
        (0, node_test_1.test)(`pluralize("${row.input}") => "${row.expected}"`, () => {
            if ('' !== row.plurals) {
                (0, utility_1.setCustomPlurals)(JSON.parse(row.plurals));
            }
            try {
                node_assert_1.default.deepStrictEqual((0, utility_1.pluralize)(row.input), row.expected);
                node_assert_1.default.deepStrictEqual((0, utility_1.depluralize)(row.expected), row.input);
            }
            finally {
                (0, utility_1.clearCustomPlurals)();
            }
        });
    }
});
(0, node_test_1.describe)('tsv-canonize', () => {
    const rows = loadTsv('canonize');
    for (const row of rows) {
        (0, node_test_1.test)(`canonize("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.canonize)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-prefix-leading-digit', () => {
    const rows = loadTsv('prefix-leading-digit');
    for (const row of rows) {
        (0, node_test_1.test)(`prefixLeadingDigit("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.prefixLeadingDigit)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-fold-name', () => {
    const rows = loadTsv('fold-name');
    for (const row of rows) {
        (0, node_test_1.test)(`foldName("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.foldName)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-sanitize-slug', () => {
    const rows = loadTsv('sanitize-slug');
    for (const row of rows) {
        (0, node_test_1.test)(`sanitizeSlug("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.sanitizeSlug)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-slug-to-pascal', () => {
    const rows = loadTsv('slug-to-pascal');
    for (const row of rows) {
        (0, node_test_1.test)(`slugToPascalCase("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.slugToPascalCase)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-transliterate', () => {
    const rows = loadTsv('transliterate');
    for (const row of rows) {
        (0, node_test_1.test)(`transliterate("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.transliterate)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-normalize-field-name', () => {
    const rows = loadTsv('normalize-field-name');
    for (const row of rows) {
        (0, node_test_1.test)(`normalizeFieldName("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.normalizeFieldName)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-clean-component-name', () => {
    const rows = loadTsv('clean-component-name');
    for (const row of rows) {
        (0, node_test_1.test)(`cleanComponentName("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.cleanComponentName)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-strip-schema-namespace', () => {
    const rows = loadTsv('strip-schema-namespace');
    for (const row of rows) {
        (0, node_test_1.test)(`stripSchemaNamespace("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.stripSchemaNamespace)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-canonize-cmp-name', () => {
    const rows = loadTsv('canonize-cmp-name');
    for (const row of rows) {
        (0, node_test_1.test)(`canonizeCmpName("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.canonizeCmpName)(row.input), row.expected);
        });
    }
});
// Guarded wrapper-suffix stripping needs the isKnownCmp checker, so it
// cannot be a pure-function TSV fixture (the TSV rows above cover the
// checker-less behavior: guarded suffixes do NOT strip).
(0, node_test_1.describe)('clean-component-name-guarded', () => {
    const known = new Set(['beneficiary', 'merchant_token', 'transaction',
        'payout', 'user_invite', 'role', 'subscriber', 'dns_record', 'asset', 'alert']);
    const isKnown = (n) => known.has(n);
    const CASES = [
        // wrapper convention: remainder is a known schema -> fold
        ['beneficiary_page_response', 'beneficiary'],
        ['merchant_token_page', 'merchant_token'],
        ['transaction_page', 'transaction'],
        ['payouts_create_response', 'payout'],
        ['user_invites_update_response', 'user_invite'],
        ['roles_create_response', 'role'],
        // real noun: remainder unknown -> keep (falls back to plain _response strip)
        ['landing_page', 'landing_page'],
        ['static_page', 'static_page'],
        ['generic_page_response', 'generic_page'],
        // DTO and collection wrappers, and a list wrapper, of a known schema
        ['subscriber_response_dto', 'subscriber'],
        ['subscriber_dto', 'subscriber'],
        ['dns_record_response_collection', 'dns_record'],
        ['dns_record_collection', 'dns_record'],
        ['dns_record_response_single', 'dns_record'],
        ['dns_record_single', 'dns_record'],
        ['list_asset_response', 'asset'],
        ['list_assets', 'asset'],
        ['agent_response_dto', 'agent_response_dto'],
        ['list_price', 'list_price'],
        // a result wrapper names its namespace when its object names nothing known
        ['alerts_add_tags_result', 'alert'],
        ['alerts_list_tags_result', 'alert'],
        ['widgets_add_parts_result', 'widgets_add_parts_result'],
    ];
    for (const [input, expected] of CASES) {
        (0, node_test_1.test)(`cleanComponentName("${input}", known) => "${expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.cleanComponentName)(input, isKnown), expected);
        });
    }
});
// ensureMinEntityName same-origin dedup is stateful (depends on the
// `existing` map), so it cannot be a pure-function TSV fixture.
(0, node_test_1.describe)('ensure-min-entity-name-longname', () => {
    const LONG = 'x'.repeat(80) + '_tail'; // truncates to the leading segment
    (0, node_test_1.test)('same origin re-encountered reuses the truncated name', () => {
        const existing = {};
        const first = (0, utility_1.ensureMinEntityName)(LONG, existing);
        existing[first] = { name: first, longname: LONG };
        node_assert_1.default.deepStrictEqual((0, utility_1.ensureMinEntityName)(LONG, existing), first);
    });
    (0, node_test_1.test)('different origin with same truncation gets a numeric suffix', () => {
        const OTHER = 'x'.repeat(80) + '_othertail';
        const existing = {};
        const first = (0, utility_1.ensureMinEntityName)(LONG, existing);
        existing[first] = { name: first, longname: LONG };
        const second = (0, utility_1.ensureMinEntityName)(OTHER, existing);
        node_assert_1.default.deepStrictEqual(second, first + '2');
        existing[second] = { name: second, longname: OTHER };
        // and each origin keeps resolving to its own entity
        node_assert_1.default.deepStrictEqual((0, utility_1.ensureMinEntityName)(LONG, existing), first);
        node_assert_1.default.deepStrictEqual((0, utility_1.ensureMinEntityName)(OTHER, existing), second);
    });
    (0, node_test_1.test)('entries without longname keep the always-suffix rule', () => {
        const existing = {};
        const first = (0, utility_1.ensureMinEntityName)(LONG, existing);
        existing[first] = { name: first };
        node_assert_1.default.deepStrictEqual((0, utility_1.ensureMinEntityName)(LONG, existing), first + '2');
    });
});
(0, node_test_1.describe)('tsv-infer-field-type', () => {
    const rows = loadTsv('infer-field-type');
    // A union is written as JSON, any other type as its token.
    const typeCell = (cell) => cell.startsWith('[') ? JSON.parse(cell) : cell;
    for (const row of rows) {
        (0, node_test_1.test)(`inferFieldType("${row.name}", ${row.specType}) => ${row.expected}`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.inferFieldType)(row.name, typeCell(row.specType)), typeCell(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-non-null-type', () => {
    const rows = loadTsv('non-null-type');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`nonNullType(${row.type}) => ${row.expected}`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.nonNullType)(JSON.parse(row.type)) ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-validator', () => {
    const rows = loadTsv('validator');
    for (const row of rows) {
        (0, node_test_1.test)(`validator("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.validator)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-infer-type-from-value', () => {
    const rows = loadTsv('infer-type-from-value');
    for (const row of rows) {
        (0, node_test_1.test)(`inferTypeFromValue(${row.input}) => "${row.expected}"`, () => {
            let input;
            if (row.input === 'null') {
                input = null;
            }
            else if (row.input === 'true') {
                input = true;
            }
            else if (row.input === 'false') {
                input = false;
            }
            else {
                input = JSON.parse(row.input);
            }
            node_assert_1.default.deepStrictEqual((0, field_1.inferTypeFromValue)(input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-listed-records', () => {
    for (const row of loadTsv('listed-records')) {
        (0, node_test_1.test)(`envelopeProp(${row.resprops}, list, ${row.example})`, () => {
            const example = JSON.parse(row.example) ?? undefined;
            node_assert_1.default.deepStrictEqual((0, utility_1.envelopeProp)(JSON.parse(row.resprops), 'list', example) ?? '', row.expected);
        });
    }
});
// A list over an object reads records and says which it dropped; one holding
// none reads the whole body and says so.
(0, node_test_1.describe)('tsv-list-body', () => {
    const rows = loadTsv('list-body');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.def, { file: row.name });
            const warnings = [];
            const quiet = () => undefined;
            const guide = await (0, heuristic01_1.heuristic01)({
                def,
                log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
                warn: (warning) => warnings.push(warning.note),
            });
            const res = {};
            for (const [ename, ent] of Object.entries(guide.entity)) {
                for (const pathdesc of Object.values(ent.path)) {
                    for (const [opname, op] of Object.entries(pathdesc.op)) {
                        res[ename + '.' + opname] = op.transform?.res ?? null;
                    }
                }
            }
            node_assert_1.default.deepStrictEqual(res, JSON.parse(row.res));
            node_assert_1.default.deepStrictEqual(warnings, JSON.parse(row.warnings));
        });
    }
});
(0, node_test_1.describe)('tsv-guide-parts', () => {
    for (const row of loadTsv('guide-parts')) {
        (0, node_test_1.test)(`guideParts(${row.input})`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.guideParts)(row.input), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-selector-parts', () => {
    for (const row of loadTsv('selector-parts')) {
        (0, node_test_1.test)(`selectorParts(${row.input})`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.selectorParts)(row.input), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-same-name', () => {
    for (const row of loadTsv('same-name')) {
        (0, node_test_1.test)(`sameName(${row.a}, ${row.b})`, () => {
            node_assert_1.default.strictEqual((0, utility_1.sameName)(row.a, row.b), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-near-miss', () => {
    for (const row of loadTsv('near-miss')) {
        (0, node_test_1.test)(`nearMiss(${row.entity}, ${row.evidence})`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.nearMiss)(row.entity, JSON.parse(row.evidence), JSON.parse(row.actions)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-near-miss-text', () => {
    for (const row of loadTsv('near-miss-text')) {
        (0, node_test_1.test)(`nearMissText(${row.entries.slice(0, 40)})`, () => {
            node_assert_1.default.strictEqual((0, utility_1.nearMissText)(JSON.parse(row.entries)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-operation-verb', () => {
    for (const row of loadTsv('operation-verb')) {
        (0, node_test_1.test)(`stripOperationVerb(canonize(${row.input}))`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.stripOperationVerb)((0, utility_1.canonize)(row.input)), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-ensure-min-entity-name', () => {
    const rows = loadTsv('ensure-min-entity-name');
    for (const row of rows) {
        (0, node_test_1.test)(`ensureMinEntityName("${row.input}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.ensureMinEntityName)(row.input, {}), row.expected);
        });
    }
});
// The known names are sorted by code point, as both guides sort them before
// asking, so the fixture cannot depend on discovery order.
(0, node_test_1.describe)('tsv-wrapper-of', () => {
    const rows = loadTsv('wrapper-of');
    for (const row of rows) {
        (0, node_test_1.test)(`wrapperOf("${row.name}", "${row.known}") => "${row.expected}"`, () => {
            const known = row.known.split(',').sort();
            const want = 'null' === row.expected ? null : row.expected;
            node_assert_1.default.deepStrictEqual((0, utility_1.wrapperOf)(row.name, known), want);
        });
    }
});
// A path segment carries no word boundaries; the component name does. This
// borrows the boundaries back, and ONLY the boundaries -- an exact
// concatenation match is required, so no row here can produce a name whose
// letters differ from the input's.
(0, node_test_1.describe)('tsv-resplit-from-cmp', () => {
    const rows = loadTsv('resplit-from-cmp');
    for (const row of rows) {
        (0, node_test_1.test)(`resplitFromCmp("${row.entname}", "${row.cmp}") => "${row.expected}"`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.resplitFromCmp)(row.entname, row.cmp, []), row.expected);
        });
    }
});
// Each entity the guide heuristic names from a whole spec, with its paths.
(0, node_test_1.describe)('tsv-entity-names', () => {
    const rows = loadTsv('entity-names');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.def, { file: row.name });
            const quiet = () => undefined;
            const guide = await (0, heuristic01_1.heuristic01)({
                def,
                log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
                warn: quiet,
            });
            const names = Object.fromEntries(Object.entries(guide.entity).map(([name, ent]) => [name, Object.keys(ent.path).sort()]));
            node_assert_1.default.deepStrictEqual(names, JSON.parse(row.expected));
        });
    }
});
// Each route the guide heuristic places, with its operations, actions and
// parameter renames.
(0, node_test_1.describe)('tsv-guide-routes', () => {
    const rows = loadTsv('guide-routes');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.def, { file: row.name });
            const quiet = () => undefined;
            const guide = await (0, heuristic01_1.heuristic01)({
                def,
                log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
                warn: quiet,
            });
            const routes = {};
            for (const [name, ent] of Object.entries(guide.entity)) {
                routes[name] = {};
                for (const [path, pd] of Object.entries(ent.path)) {
                    routes[name][path] = {
                        op: Object.keys(pd.op ?? {}).sort(),
                        action: Object.keys(pd.action ?? {}).sort(),
                        rename: Object.fromEntries(Object.entries(pd.rename?.param ?? {})
                            .map(([k, v]) => [k, v?.target ?? v])),
                    };
                }
            }
            node_assert_1.default.deepStrictEqual(routes, JSON.parse(row.expected));
        });
    }
});
// The paths the guide counts: a vendor extension beside them is no path.
(0, node_test_1.describe)('tsv-path-metrics', () => {
    const rows = loadTsv('path-metrics');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.def, { file: row.name });
            const quiet = () => undefined;
            const guide = await (0, heuristic01_1.heuristic01)({
                def,
                log: { info: quiet, debug: quiet, warn: quiet, error: quiet },
                warn: quiet,
            });
            const count = guide.metrics.count;
            node_assert_1.default.deepStrictEqual({ count: { path: count.path, method: count.method, tag: count.tag },
                entity: Object.keys(guide.entity).sort() }, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-nom', () => {
    const rows = loadTsv('nom');
    for (const row of rows) {
        (0, node_test_1.test)(`nom(${row.object}, "${row.format}") => "${row.expected}"`, () => {
            const obj = JSON.parse(row.object);
            node_assert_1.default.deepStrictEqual((0, utility_1.nom)(obj, row.format), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-format-json-src', () => {
    const rows = loadTsv('format-json-src');
    for (const row of rows) {
        (0, node_test_1.test)(`formatJsonSrc(${JSON.stringify(row.input)})`, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.formatJsonSrc)(row.input), row.expected);
        });
    }
});
// Each model file must read back as the value written: a string cannot end
// early, and a key ending in _COMMENT is data.
(0, node_test_1.describe)('tsv-format-jsonic', () => {
    for (const row of loadTsv('format-jsonic')) {
        (0, node_test_1.test)(`formatJSONIC(${row.input})`, () => {
            const written = (0, utility_1.formatJSONIC)(JSON.parse(row.input), { comments: false });
            node_assert_1.default.deepStrictEqual(written, JSON.parse(row.expected));
            node_assert_1.default.deepStrictEqual(new aontu_1.Aontu().generate(written), JSON.parse(row.readback));
        });
    }
    (0, node_test_1.test)('a comment stays on its line', () => {
        const written = (0, utility_1.formatJSONIC)({ a: 1, a_COMMENT: 'note\ninjected: true' });
        node_assert_1.default.deepStrictEqual(written, '{\n  a: 1  # note injected: true\n}\n');
        node_assert_1.default.deepStrictEqual(new aontu_1.Aontu().generate(written), { a: 1 });
    });
});
(0, node_test_1.describe)('tsv-yaml-aliased-size', () => {
    for (const row of loadTsv('yaml-aliased-size')) {
        (0, node_test_1.test)(`yamlAliasedSize(${row.source})`, () => {
            node_assert_1.default.deepStrictEqual((0, openapi_1.aliasedSize)(JSON.parse(row.source)), Number(row.size));
        });
    }
    (0, node_test_1.test)('a definition whose aliases expand past the limit is refused before parsing', async () => {
        let src = 'openapi: 3.0.3\ninfo: {title: t, version: "1"}\npaths: {}\n' +
            'l0: &l0 ["lol","lol","lol","lol","lol","lol","lol","lol","lol"]\n';
        for (let i = 1; i <= 7; i++)
            src += `l${i}: &l${i} [${Array(9).fill('*l' + (i - 1)).join(',')}]\n`;
        await node_assert_1.default.rejects((0, parse_1.parse)('OpenAPI', src, { file: 'bomb.yaml' }), /YAML aliases would expand the source to about \d+ bytes, past the limit of 1000000/);
    });
});
(0, node_test_1.describe)('tsv-parse-errors', () => {
    const rows = loadTsv('parse-errors');
    for (const row of rows) {
        (0, node_test_1.test)(`parse("${row.kind}", ...) rejects /${row.errorPattern}/`, async () => {
            const source = row.source;
            const pm = { file: 'test-file' };
            const pattern = new RegExp(row.errorPattern);
            await node_assert_1.default.rejects((0, parse_1.parse)(row.kind, source, pm), pattern);
        });
    }
    (0, node_test_1.test)('parse rejects undefined source with /string/', async () => {
        const pm = { file: 'test-file' };
        await node_assert_1.default.rejects((0, parse_1.parse)('OpenAPI', undefined, pm), /string/);
    });
    (0, node_test_1.test)('parse rejects multi-line YAML comments with /empty/', async () => {
        const pm = { file: 'test-file' };
        await node_assert_1.default.rejects((0, parse_1.parse)('OpenAPI', '# comment 1\n# comment 2', pm), /empty/);
    });
    (0, node_test_1.test)('parse rejects YAML syntax error with /syntax/', async () => {
        const pm = { file: 'test-file' };
        await node_assert_1.default.rejects((0, parse_1.parse)('OpenAPI', 'openapi: 3.0.0\na::1', pm), /syntax/);
    });
});
(0, node_test_1.describe)('tsv-paths-problem', () => {
    const rows = loadTsv('paths-problem');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, utility_1.pathsProblem)(JSON.parse(row.def)) ?? '', row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-cut-off', () => {
    const rows = loadTsv('cut-off');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, utility_1.cutOffProblem)(JSON.parse(row.source)) ?? '', row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-fixName', () => {
    (0, node_test_1.test)('fixName sets lowercase, camelCase, and UPPERCASE', () => {
        const base = {};
        (0, transform_1.fixName)(base, 'planet');
        node_assert_1.default.deepStrictEqual(base.name, 'planet');
        node_assert_1.default.deepStrictEqual(base.Name, 'Planet');
        node_assert_1.default.deepStrictEqual(base.NAME, 'PLANET');
    });
    (0, node_test_1.test)('fixName with custom prop', () => {
        const base = {};
        (0, transform_1.fixName)(base, 'moon', 'entity');
        node_assert_1.default.deepStrictEqual(base.entity, 'moon');
        node_assert_1.default.deepStrictEqual(base.Entity, 'Moon');
        node_assert_1.default.deepStrictEqual(base.ENTITY, 'MOON');
    });
    (0, node_test_1.test)('fixName with null base does not throw', () => {
        (0, transform_1.fixName)(null, 'test');
        (0, transform_1.fixName)(undefined, 'test');
    });
});
(0, node_test_1.describe)('tsv-GuideShape', () => {
    (0, node_test_1.test)('GuideShape validates default structure', () => {
        const result = (0, transform_1.GuideShape)({
            entity: { foo: {} },
            control: {},
            transform: {},
            manual: {},
        });
        // `as any` because of a shape 11 typing change, not a runtime one. Produced<V,R>
        // now prefers the SHAPE's type over the input's for overlapping keys, so
        // `entity` is statically `{}` even though the open shape passes `foo`
        // through at runtime. This assertion is exactly the check that it does.
        node_assert_1.default.deepStrictEqual(result.entity.foo, {});
    });
});
(0, node_test_1.describe)('tsv-cleanTransform-extended', () => {
    (0, node_test_1.test)('removes nested empty objects', async () => {
        const ctx = {
            apimodel: {
                a: { b: { c: {} } },
                d: { e: 1 },
            }
        };
        await (0, clean_1.cleanTransform)(ctx);
        node_assert_1.default.deepStrictEqual(ctx.apimodel.d, { e: 1 });
        node_assert_1.default.strictEqual(ctx.apimodel.a, undefined);
    });
    (0, node_test_1.test)('removes undefined values', async () => {
        const ctx = {
            apimodel: {
                a: { x: undefined, y: 1 },
            }
        };
        await (0, clean_1.cleanTransform)(ctx);
        node_assert_1.default.deepStrictEqual(ctx.apimodel, { a: { y: 1 } });
    });
    (0, node_test_1.test)('removes $ suffixed keys', async () => {
        const ctx = {
            apimodel: {
                good: { x: 1 },
                bad$: { x: 2 },
                paths$: [{ a: 1 }],
            }
        };
        await (0, clean_1.cleanTransform)(ctx);
        node_assert_1.default.strictEqual(ctx.apimodel.bad$, undefined);
        node_assert_1.default.strictEqual(ctx.apimodel.paths$, undefined);
        node_assert_1.default.deepStrictEqual(ctx.apimodel.good, { x: 1 });
    });
    (0, node_test_1.test)('preserves non-empty arrays', async () => {
        const ctx = {
            apimodel: {
                items: [1, 2, 3],
                nested: { arr: [{ x: 1 }] },
            }
        };
        await (0, clean_1.cleanTransform)(ctx);
        node_assert_1.default.deepStrictEqual(ctx.apimodel.items, [1, 2, 3]);
        node_assert_1.default.deepStrictEqual(ctx.apimodel.nested.arr, [{ x: 1 }]);
    });
});
(0, node_test_1.describe)('tsv-getModelPath-extended', () => {
    (0, node_test_1.test)('deep nested access', () => {
        const model = { a: { b: { c: { d: { e: 42 } } } } };
        const [v] = [(0, utility_1.getModelPath)(model, 'a.b.c.d.e')];
        node_assert_1.default.deepStrictEqual(v, 42);
    });
    (0, node_test_1.test)('array value access', () => {
        const model = { items: [10, 20, 30] };
        const v = (0, utility_1.getModelPath)(model, 'items');
        node_assert_1.default.deepStrictEqual(v, [10, 20, 30]);
    });
    (0, node_test_1.test)('boolean and falsy values', () => {
        const model = { a: { zero: 0, empty: '', flag: false } };
        node_assert_1.default.deepStrictEqual((0, utility_1.getModelPath)(model, 'a.zero'), 0);
        node_assert_1.default.deepStrictEqual((0, utility_1.getModelPath)(model, 'a.empty'), '');
        node_assert_1.default.deepStrictEqual((0, utility_1.getModelPath)(model, 'a.flag'), false);
    });
    (0, node_test_1.test)('required false returns undefined for missing', () => {
        const model = { a: 1 };
        node_assert_1.default.deepStrictEqual((0, utility_1.getModelPath)(model, 'b.c', { required: false }), undefined);
    });
    (0, node_test_1.describe)('find walks a graph, not a tree', () => {
        (0, node_test_1.test)('a self-referential object terminates', () => {
            const a = { name: 'a' };
            a.self = a;
            const hits = (0, utility_1.find)(a, 'name');
            node_assert_1.default.deepStrictEqual(hits.map((h) => h.val), ['a']);
        });
        (0, node_test_1.test)('a cycle through a list terminates, and every match is found once', () => {
            const parent = { name: 'parent' };
            const child = { name: 'child', parent };
            parent.kids = [child];
            const hits = (0, utility_1.find)(parent, 'name');
            node_assert_1.default.deepStrictEqual(hits.map((h) => h.val).sort(), ['child', 'parent']);
        });
        (0, node_test_1.test)('two references to one object are not two results', () => {
            const shared = { name: 'shared' };
            const root = { a: shared, b: shared, c: { d: shared } };
            node_assert_1.default.strictEqual((0, utility_1.find)(root, 'name').length, 1);
        });
    });
    (0, node_test_1.test)('active filtering', () => {
        const model = {
            items: {
                a: { name: 'a', active: true },
                b: { name: 'b', active: false },
                c: { name: 'c', active: true },
            }
        };
        const v = (0, utility_1.getModelPath)(model, 'items');
        node_assert_1.default.strictEqual(v.b, undefined);
        node_assert_1.default.deepStrictEqual(v.a.name, 'a');
        node_assert_1.default.deepStrictEqual(v.c.name, 'c');
    });
});
(0, node_test_1.describe)('tsv-envelope-prop', () => {
    const rows = loadTsv('envelope-prop');
    for (const row of rows) {
        (0, node_test_1.test)(`envelopeProp(${row.resprops}, "${row.opname}") => "${row.expected}"`, () => {
            const resprops = JSON.parse(row.resprops);
            const expected = '' === row.expected ? null : row.expected;
            node_assert_1.default.deepStrictEqual((0, utility_1.envelopeProp)(resprops, row.opname), expected);
        });
    }
});
(0, node_test_1.describe)('tsv-entity-wrapper-prop', () => {
    const rows = loadTsv('entity-wrapper-prop');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const schema = JSON.parse(row.schema);
            node_assert_1.default.strictEqual((0, utility_1.isEntityWrapperProp)(schema), 'true' === row.expected);
            // A parsed schema is shared between references, so it is left as it was.
            node_assert_1.default.strictEqual(JSON.stringify(schema), row.schema);
        });
    }
});
(0, node_test_1.describe)('tsv-may-be-scalar', () => {
    const rows = loadTsv('may-be-scalar');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, utility_1.mayBeScalar)(JSON.parse(row.schema)), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-ops-named', () => {
    const rows = loadTsv('ops-named');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const named = (0, utility_1.opsNamed)(JSON.parse(row.path), ...JSON.parse(row.opnames));
            node_assert_1.default.deepStrictEqual(named.map((gop) => gop.method), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-envelope-item-ref', () => {
    const rows = loadTsv('envelope-item-ref');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`envelopeItemRef(${row.schema}, "${row.opname}") => "${row.expected}"`, () => {
            const expected = '' === row.expected ? null : row.expected;
            node_assert_1.default.strictEqual((0, utility_1.envelopeItemRef)(JSON.parse(row.schema), row.opname), expected);
        });
    }
});
(0, node_test_1.describe)('tsv-composed-envelope-prop', () => {
    const rows = loadTsv('composed-envelope-prop');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`composedEnvelopeProp(${row.schema}, "${row.opname}") => "${row.expected}"`, () => {
            const expected = '' === row.expected ? null : row.expected;
            node_assert_1.default.strictEqual((0, utility_1.composedEnvelopeProp)(JSON.parse(row.schema), row.opname), expected);
        });
    }
});
(0, node_test_1.describe)('tsv-answers-page', () => {
    const rows = loadTsv('answers-page');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, utility_1.answersPage)(JSON.parse(row.schema)), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-answers-record-map', () => {
    const rows = loadTsv('answers-record-map');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, utility_1.answersRecordMap)(JSON.parse(row.schema)), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-holds-page', () => {
    const rows = loadTsv('holds-page');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, utility_1.holdsPage)(JSON.parse(row.props)), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-page-transform', () => {
    const rows = loadTsv('page-transform');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.pageTransform)(JSON.parse(row.props), row.records) ?? null, JSON.parse(row.page));
        });
    }
});
(0, node_test_1.describe)('tsv-page-params', () => {
    const rows = loadTsv('page-params');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.pageParams)(JSON.parse(row.declared), JSON.parse(row.page) ?? undefined), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-merged-properties', () => {
    const rows = loadTsv('merged-properties');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`mergedProperties(${row.schema}) => ${row.expected}`, () => {
            const got = (0, utility_1.mergedProperties)(JSON.parse(row.schema));
            const expected = '' === row.expected ? undefined : JSON.parse(row.expected);
            node_assert_1.default.deepStrictEqual(undefined === got ? undefined : JSON.parse(JSON.stringify(got)), expected);
        });
    }
});
(0, node_test_1.describe)('tsv-merged-required', () => {
    const rows = loadTsv('merged-required');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`mergedRequired(${row.schema}) => ${row.expected}`, () => {
            node_assert_1.default.deepStrictEqual([...(0, utility_1.mergedRequired)(JSON.parse(row.schema))].sort(), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-infer-fields-from-examples', () => {
    const rows = loadTsv('infer-fields-from-examples');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`inferFieldsFromExamples(${row.opdef}, "${row.envelope}") => ${row.expected}`, () => {
            const fields = (0, field_1.inferFieldsFromExamples)(JSON.parse(row.opdef), '' === row.envelope ? null : row.envelope);
            node_assert_1.default.deepStrictEqual(fields.map((f) => f.key$ + ':' + f.type), JSON.parse(row.expected));
        });
    }
});
// Where a response transform reads the record it answers with.
(0, node_test_1.describe)('tsv-transform-place', () => {
    const rows = loadTsv('transform-place');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const place = (0, field_1.transformPlace)(JSON.parse(row.schema), JSON.parse(row.res));
            node_assert_1.default.deepStrictEqual(JSON.parse(JSON.stringify(place.record ?? null)), JSON.parse(row.record));
            node_assert_1.default.strictEqual(place.envelope ?? '', row.envelope);
        });
    }
});
(0, node_test_1.describe)('tsv-arg-example', () => {
    const rows = loadTsv('arg-example');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`resolveArgExample(${row.argdef}, ${row.schema})`, () => {
            const ex = (0, args_1.resolveArgExample)(JSON.parse(row.argdef), JSON.parse(row.schema));
            node_assert_1.default.deepStrictEqual(undefined === ex ? {} : { ex }, JSON.parse(row.expected));
        });
    }
});
// Whether a create's request requires each field: only the parent's `required`
// says so, never an object property's own list of its fields.
(0, node_test_1.describe)('tsv-field-required', () => {
    const rows = loadTsv('field-required');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const schema = JSON.parse(row.schema);
            const before = JSON.stringify(schema);
            const ment = {
                name: 'thing',
                fields: {},
                op: { create: { name: 'create', points: [{ m: 'POST', o: '/things' }] } },
            };
            const content = { 'application/json': { schema } };
            const def = { paths: { '/things': { post: {
                            requestBody: { content }, responses: { '201': { content } },
                        } } } };
            await (0, field_1.fieldTransform)({ apimodel: { main: { kit: { entity: { thing: ment } } } }, def });
            const got = Object.fromEntries(Object.values(ment.fields).map((f) => [f.n, f.r]));
            node_assert_1.default.deepStrictEqual(got, JSON.parse(row.expected));
            // A parsed schema is shared between references, so it is left as it was
            // (the walk names each property with `key$`, as parsing does).
            node_assert_1.default.equal(JSON.stringify(schema, (k, v) => 'key$' === k ? undefined : v), before);
        });
    }
});
// The field the transform builds from one property, beside a plain property
// so that the record is not read as an envelope around it.
(0, node_test_1.describe)('tsv-allof-field', () => {
    const rows = loadTsv('allof-field');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const schema = JSON.parse(row.schema);
            const members = JSON.stringify(schema.allOf);
            const ment = {
                name: 'thing',
                fields: {},
                op: { load: { name: 'load', points: [{ m: 'GET', o: '/things' }] } },
            };
            const def = { paths: { '/things': { get: { responses: { '200': { content: {
                                        'application/json': { schema: { type: 'object', properties: {
                                                    [row.field]: schema, label: { type: 'string' },
                                                } } },
                                    } } } } } } };
            await (0, field_1.fieldTransform)({ apimodel: { main: { kit: { entity: { thing: ment } } } }, def });
            const field = Object.values(ment.fields).find((f) => row.field === f.n);
            const got = Object.fromEntries(['t', 'fo', 'sh', 'de', 'ro', 'wo']
                .filter((key) => undefined !== field?.[key])
                .map((key) => [key, field[key]]));
            node_assert_1.default.deepStrictEqual(got, JSON.parse(row.expected));
            // A parsed schema is shared between references, so it is left as it was.
            node_assert_1.default.strictEqual(JSON.stringify(schema.allOf), members);
        });
    }
});
// The fields the transform builds for one operation whose response, and
// request when it has one, compose their properties with allOf or a union
// beside null.
(0, node_test_1.describe)('tsv-allof-record', () => {
    const rows = loadTsv('allof-record');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const method = 'load' === row.op ? 'get' : 'post';
            const body = (src) => ({ content: { 'application/json': { schema: JSON.parse(src) } } });
            const opdef = { responses: { 200: body(row.response) } };
            if ('' !== row.request) {
                opdef.requestBody = body(row.request);
            }
            const ment = {
                name: 'job',
                fields: {},
                op: { [row.op]: { name: row.op, points: [{ o: '/jobs', m: method.toUpperCase(), k: 'json' }] } },
            };
            await (0, field_1.fieldTransform)({
                apimodel: { main: { kit: { entity: { job: ment } } } },
                def: { paths: { '/jobs': { [method]: opdef } } },
            });
            const got = {};
            for (const name of Object.keys(ment.fields)) {
                const field = ment.fields[name];
                got[name] = Object.fromEntries(['t', 'r', 'sh', 'fo', 'ro', 'wo', 'de', 'union', 'op']
                    .filter((key) => undefined !== field[key] &&
                    !('op' === key && 0 === Object.keys(field.op).length))
                    .map((key) => [key, field[key]]));
            }
            node_assert_1.default.deepStrictEqual(got, JSON.parse(row.expected));
        });
    }
});
// One field declared by a load's response and then by a create's request,
// the order the field transform reads them in. A route's fourth word is the
// body path its response transform reads.
(0, node_test_1.describe)('tsv-single-identity', () => {
    const rows = loadTsv('single-identity');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const ment = { name: 'thing', fields: {}, op: {} };
            const paths = {};
            const records = JSON.parse(row.routerecords);
            for (const route of row.routes.split(';')) {
                const [opname, method, path, res] = route.split(' ');
                const elems = path.split('/').filter((e) => '' !== e);
                const last = elems.length - 1;
                const wire = (e) => e.slice(1, -1);
                const keyed = elems[last].startsWith('{') && 'id' !== wire(elems[last]);
                const point = {
                    o: path, m: method, k: 'http',
                    s: elems.map((e, i) => !e.startsWith('{') ? { lit: e } :
                        { var: i === last ? 'id' : wire(e) }),
                    g: { params: elems.filter((e) => e.startsWith('{')).map((e) => ({ n: e === elems[last] ? 'id' : wire(e), or: wire(e), k: 'param' })) },
                    r: { param: keyed ? { [wire(elems[last])]: 'id' } : {} },
                    ...(null == res ? {} : { t: { res: '`' + res + '`' } }),
                };
                ment.op[opname] = { name: opname, points: [...(ment.op[opname]?.points || []), point] };
                const properties = records[method + ' ' + path] ?? JSON.parse(row.record);
                paths[path] = { ...(paths[path] || {}), [method.toLowerCase()]: { responses: { 200: {
                                content: { 'application/json': { schema: { type: 'object', properties } } },
                            } } } };
            }
            const guide = { entity: { thing: { id: JSON.parse(row.guide) } } };
            await (0, field_1.fieldTransform)({ apimodel: { main: { kit: { entity: { thing: ment } } } },
                def: { paths }, guide });
            node_assert_1.default.deepStrictEqual(ment.id, JSON.parse(row.expected));
            node_assert_1.default.strictEqual(null != ment.fields.id, 'true' === row.idfield);
            node_assert_1.default.deepStrictEqual(Object.keys(ment.fields), JSON.parse(row.fields));
            for (const name of Object.keys(ment.fields)) {
                node_assert_1.default.strictEqual(ment.fields[name].n, name);
            }
        });
    }
});
(0, node_test_1.describe)('tsv-field-merge', () => {
    const rows = loadTsv('field-merge');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const record = (src) => ({ content: { 'application/json': { schema: {
                            type: 'object', properties: { value: JSON.parse(src), label: { type: 'string' } },
                        } } } });
            const ment = {
                name: 'thing',
                fields: {},
                op: {
                    load: { name: 'load', points: [{ o: '/things', m: 'GET', k: 'json' }] },
                    create: { name: 'create', points: [{ o: '/things', m: 'POST', k: 'json' }] },
                },
            };
            const def = { paths: { '/things': {
                        get: { responses: { 200: record(row.load) } },
                        post: { requestBody: record(row.create) },
                    } } };
            await (0, field_1.fieldTransform)({ apimodel: { main: { kit: { entity: { thing: ment } } } }, def });
            const field = ment.fields.value;
            const got = Object.fromEntries(['t', 'fo', 'ro', 'wo', 'de', 'op']
                .filter((key) => undefined !== field?.[key])
                .filter((key) => 'op' !== key || 0 < Object.keys(field.op).length)
                .map((key) => [key, field[key]]));
            node_assert_1.default.deepStrictEqual(got, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-path-resource', () => {
    const rows = loadTsv('path-resource');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`pathResource("${row.path}", "${row.method}") => "${row.expected}"`, () => {
            const parts = row.path.split('/').filter((p) => '' !== p);
            const expected = '' === row.expected ? null : row.expected;
            node_assert_1.default.strictEqual((0, heuristic01_1.pathResource)(parts, row.method), expected);
        });
    }
});
(0, node_test_1.describe)('tsv-naming-schemas', () => {
    const rows = loadTsv('naming-schemas');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`namingSchemas(${row.name})`, () => {
            const paths = JSON.parse(row.paths);
            const envelope = JSON.parse(row.envelope);
            const [method, path] = row.route.split(' ');
            const answered = (0, heuristic01_1.answeredRefs)({ paths }, envelope);
            const refs = (0, heuristic01_1.namingSchemas)(method, paths[path][method.toLowerCase()].responses, answered, envelope).map((schema) => (0, heuristic01_1.namingRef)(schema, envelope));
            node_assert_1.default.deepStrictEqual(refs, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-distinct-share', () => {
    const rows = loadTsv('distinct-share');
    const route = (cell) => {
        const [methods, path] = cell.split(' ');
        return { methods: methods.split(','), path };
    };
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`distinctShare(${row.name}) => ${row.expected}`, () => {
            const share = route(row.share);
            const item = route(row.item);
            node_assert_1.default.strictEqual((0, heuristic01_1.distinctShare)(JSON.parse(row.def), share.path, share.methods, item.path, item.methods), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-distinct-record', () => {
    const rows = loadTsv('distinct-record');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`distinctRecord(${row.name}) => ${row.expected}`, () => {
            node_assert_1.default.strictEqual((0, heuristic01_1.distinctRecord)(JSON.parse(row.share), JSON.parse(row.item)), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-shared-routes', () => {
    const rows = loadTsv('shared-routes');
    const list = (cell, sep) => '' === cell ? [] : cell.split(sep);
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`sharedRoutes(${row.name}) => "${row.expected}"`, () => {
            const routes = list(row.routes, ';').map((route) => {
                const [cmp, method, path, op] = route.split(' ');
                return { cmp, method, path, op };
            });
            node_assert_1.default.deepStrictEqual((0, heuristic01_1.sharedRoutes)(routes, list(row.records, ',')), list(row.expected, ';'));
        });
    }
});
(0, node_test_1.describe)('tsv-entity-param-names', () => {
    const rows = loadTsv('entity-param-names');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`entityParamNames(${row.name})`, () => {
            node_assert_1.default.deepStrictEqual((0, heuristic01_1.entityParamNames)(JSON.parse(row.paths)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-rename-target', () => {
    const rows = loadTsv('rename-target');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, utility_1.renameTarget)(row.wire, JSON.parse(row.renames)) ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-name-param', () => {
    const rows = loadTsv('name-param');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`isNameParam("${row.param}") => ${row.expected}`, () => {
            node_assert_1.default.strictEqual((0, heuristic01_1.isNameParam)(row.param), 'true' === row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-verb-parts', () => {
    const rows = loadTsv('verb-parts');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`verbParts(${row.name})`, () => {
            node_assert_1.default.deepStrictEqual((0, heuristic01_1.verbParts)(row.path.split('/').filter((p) => '' !== p)), JSON.parse(row.parts));
        });
    }
});
(0, node_test_1.describe)('tsv-path-segments', () => {
    const rows = loadTsv('path-segments');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`resolvePathList(${row.name})`, () => {
            const paths = (0, entity_1.resolvePathList)({
                path: { [row.path]: { rename: { param: JSON.parse(row.rename) } } },
            }, { paths: {} });
            node_assert_1.default.deepStrictEqual(paths[0].segments, JSON.parse(row.segments));
        });
    }
});
(0, node_test_1.describe)('tsv-resolve-args', () => {
    const rows = loadTsv('resolve-args');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const point = {
                o: row.path, m: 'GET', r: { param: JSON.parse(row.rename), ...JSON.parse(row.renames) },
                g: {}, q: { exist: [] }, t: {},
            };
            const warnings = [];
            await (0, args_1.argsTransform)({
                apimodel: { main: { kit: { entity: { widget: {
                                    name: 'widget', op: { load: { name: 'load', points: [point] } },
                                } } } } },
                def: { paths: { [row.path]: { get: { parameters: JSON.parse(row.parameters) } } } },
                warn: (warning) => warnings.push(warning),
            });
            const args = (kind) => (point.g[kind] ?? [])
                .map((arg) => ({ n: arg.n, or: arg.or, k: arg.k, r: arg.r }));
            for (const kind of ['params', 'query', 'header', 'cookie']) {
                node_assert_1.default.deepStrictEqual(args(kind), JSON.parse(row[kind]), kind);
            }
            node_assert_1.default.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings));
        });
    }
});
// A Swagger 2 row's `openapi3` column is the parameter it converts to, which
// must give the same argument. An `arg` of null is no argument at all.
(0, node_test_1.describe)('tsv-param-schema', () => {
    const rows = loadTsv('param-schema');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    async function argsOf(path, parameter) {
        const point = {
            o: path, m: 'GET', r: { param: {} }, g: {}, q: { exist: [] }, t: {},
        };
        const warnings = [];
        await (0, args_1.argsTransform)({
            apimodel: { main: { kit: { entity: { widget: {
                                name: 'widget', op: { load: { name: 'load', points: [point] } },
                            } } } } },
            def: { paths: { [path]: { get: { parameters: [parameter] } } } },
            warn: (warning) => warnings.push(warning),
        });
        node_assert_1.default.deepStrictEqual(warnings.map((warning) => warning.note), []);
        return Object.values(point.g).flat().map((arg) => ({
            n: arg.n, or: arg.or, t: arg.t, k: arg.k, r: arg.r,
            ...(undefined === arg.ex ? {} : { ex: arg.ex }),
        }));
    }
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const arg = JSON.parse(row.arg);
            const want = null == arg ? [] : [arg];
            node_assert_1.default.deepStrictEqual(await argsOf(row.path, JSON.parse(row.parameter)), want);
            if ('-' !== row.openapi3) {
                node_assert_1.default.deepStrictEqual(await argsOf(row.path, JSON.parse(row.openapi3)), want);
            }
        });
    }
});
// The style and explode an argument is sent with: as declared, as its location
// does, or as a Swagger 2 array's collection format says. Null for neither.
(0, node_test_1.describe)('tsv-arg-style', () => {
    const rows = loadTsv('arg-style');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const parameter = JSON.parse(row.parameter);
            const path = 'path' === parameter.in ? '/widgets/{id}' : '/widgets';
            const point = { o: path, m: 'GET', r: { param: {} }, g: {}, q: { exist: [] }, t: {} };
            await (0, args_1.argsTransform)({
                apimodel: { main: { kit: { entity: { widget: {
                                    name: 'widget', op: { load: { name: 'load', points: [point] } },
                                } } } } },
                def: {
                    ...(JSON.parse(row.swagger) ? { swagger: '2.0' } : { openapi: '3.0.0' }),
                    paths: { [path]: { get: { parameters: [parameter] } } },
                },
                warn: () => undefined,
            });
            const args = Object.values(point.g).flat();
            node_assert_1.default.strictEqual(args.length, 1);
            node_assert_1.default.deepStrictEqual([args[0].style ?? null, args[0].explode ?? null], [JSON.parse(row.style), JSON.parse(row.explode)]);
        });
    }
});
(0, node_test_1.describe)('tsv-info-summary', () => {
    for (const row of loadTsv('info-summary')) {
        (0, node_test_1.test)(`resolveSummary(${row.def.slice(0, 60)})`, () => {
            node_assert_1.default.strictEqual((0, top_2.resolveSummary)(JSON.parse(row.def)) ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-info-website', () => {
    for (const row of loadTsv('info-website')) {
        (0, node_test_1.test)(`resolveWebsite(${row.def.slice(0, 40)}, ${row.servers})`, () => {
            node_assert_1.default.strictEqual((0, top_2.resolveWebsite)(JSON.parse(row.def), JSON.parse(row.servers)) ?? null, JSON.parse(row.expected));
        });
    }
});
function relationSegments(path) {
    return path.split('/').filter((part) => '' !== part).map((part) => part.startsWith('{') && part.endsWith('}') ? { var: part.slice(1, -1) } : { lit: part });
}
// A link is written `kind entity`, with its `via` after it when it has one.
function relationLink(text) {
    const [kind, entity, via] = text.split(' ');
    return { kind: kind, ...(null == via ? {} : { via }), entity };
}
function relationText(chains) {
    return chains.map((chain) => chain.map((link) => [link.kind, link.entity, ...(null == link.via ? [] : [link.via])].join(' ')));
}
(0, node_test_1.describe)('tsv-relation-path', () => {
    for (const row of loadTsv('relation-path')) {
        const entities = new Set(JSON.parse(row.entities));
        const run = JSON.parse(row.run);
        const paths = JSON.parse(row.paths).map(relationSegments);
        (0, node_test_1.test)('pathChains: ' + row.name, () => {
            node_assert_1.default.deepStrictEqual(relationText((0, relation_1.pathChains)(row.entity, entities, paths)), JSON.parse(row.chains));
        });
        (0, node_test_1.test)('areaCandidates: ' + row.name, () => {
            node_assert_1.default.deepStrictEqual(paths.map((segments) => (0, relation_1.areaCandidates)(segments, row.entity, entities, run)), JSON.parse(row.candidates));
        });
        (0, node_test_1.test)('entityArea: ' + row.name, () => {
            node_assert_1.default.strictEqual((0, relation_1.entityArea)(paths.map((segments) => (0, relation_1.areaPath)(segments, row.entity, entities, run))) ?? null, JSON.parse(row.area));
        });
    }
});
(0, node_test_1.describe)('tsv-relation-area', () => {
    for (const row of loadTsv('relation-area')) {
        (0, node_test_1.test)('readAreas: ' + row.name, () => {
            const paths = new Map(Object.entries(JSON.parse(row.paths))
                .map(([entity, list]) => [entity, list.map(relationSegments)]));
            const got = (0, relation_1.readAreas)(paths);
            node_assert_1.default.deepStrictEqual((0, relation_1.leadingRun)(paths), JSON.parse(row.run));
            node_assert_1.default.deepStrictEqual(got.run, JSON.parse(row.run));
            node_assert_1.default.deepStrictEqual({ ...got.area }, JSON.parse(row.areas));
            node_assert_1.default.deepStrictEqual({ ...got.segment }, JSON.parse(row.segments));
        });
    }
});
(0, node_test_1.describe)('tsv-relation-version', () => {
    for (const row of loadTsv('relation-version')) {
        (0, node_test_1.test)(`versionLiteral(${row.segment})`, () => {
            node_assert_1.default.strictEqual((0, relation_1.versionLiteral)(row.segment), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-relation-id-target', () => {
    for (const row of loadTsv('relation-id-target')) {
        (0, node_test_1.test)(`idTarget(${row.name}, ${row.entities})`, () => {
            node_assert_1.default.strictEqual((0, relation_1.idTarget)(row.name, new Set(JSON.parse(row.entities))) ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-relation-reason', () => {
    for (const row of loadTsv('relation-reason')) {
        (0, node_test_1.test)('entityChains: ' + row.name, () => {
            const chains = new Map(Object.entries(JSON.parse(row.chains))
                .map(([entity, list]) => [entity, list.map((chain) => chain.map(relationLink))]));
            const found = (col) => JSON.parse(col)
                .map(([entity, via]) => ({ entity, via }));
            node_assert_1.default.deepStrictEqual(relationText((0, relation_1.entityChains)(row.entity, chains, {
                query: found(row.query), body: found(row.body), field: found(row.field),
            })), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-array-body-field', () => {
    const rows = loadTsv('array-body-field');
    for (const row of rows) {
        (0, node_test_1.test)(`arrayBodyField(${row.schema}, ${row.entity}, ${row.taken})`, () => {
            node_assert_1.default.deepStrictEqual((0, heuristic01_1.arrayBodyField)(JSON.parse(row.schema), row.entity, JSON.parse(row.taken)), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-closed-body-transform', () => {
    const rows = loadTsv('closed-body-transform');
    for (const row of rows) {
        (0, node_test_1.test)(`closedBodyTransform(${row.schema})`, () => {
            const got = (0, utility_1.closedBodyTransform)(JSON.parse(row.schema));
            node_assert_1.default.deepStrictEqual(null == got ? null : { ...got }, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-request-wrapper-of', () => {
    const rows = loadTsv('request-wrapper-of');
    for (const row of rows) {
        (0, node_test_1.test)(`requestWrapperOf(${row.req})`, () => {
            node_assert_1.default.strictEqual((0, utility_1.requestWrapperOf)(JSON.parse(row.req)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-request-envelope', () => {
    const rows = loadTsv('request-envelope');
    // The name lookup as ResolveTransform performs it.
    function wrapperName(schema, origname, name) {
        const props = schema?.properties;
        return null != props?.[origname] ? origname :
            null != props?.[name] ? name : '';
    }
    for (const row of rows) {
        (0, node_test_1.test)(`request envelope ${row.reqschema} (${row.origname}/${row.name})`, () => {
            node_assert_1.default.strictEqual(wrapperName(JSON.parse(row.reqschema), row.origname, row.name), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-graphql-classify', () => {
    const rows = loadTsv('graphql-classify', TS_ONLY_TSV_DIR);
    for (const row of rows) {
        (0, node_test_1.test)(`graphql classify ${row.name}`, () => {
            const sig = JSON.parse(row.in);
            const expected = JSON.parse(row.out);
            const got = (0, graphql01_1.classifyGraphQLField)(sig, 'none');
            // `why` is a diagnostic trace, not part of the contract.
            delete got.why;
            node_assert_1.default.deepStrictEqual(got, expected);
        });
    }
});
(0, node_test_1.describe)('tsv-auth-exchange', () => {
    const rows = loadTsv('auth-exchange');
    for (const row of rows) {
        (0, node_test_1.test)(`authExchangeOp(${row.note}) => ${row.expected || 'null'}`, () => {
            const op = JSON.parse(row.op);
            const secured = 'true' === row.secured;
            const expected = '' === row.expected ? null : JSON.parse(row.expected);
            node_assert_1.default.deepStrictEqual((0, utility_1.authExchangeOp)(op, secured), expected);
        });
    }
});
(0, node_test_1.describe)('tsv-select', () => {
    const rows = loadTsv('select');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const ent = JSON.parse(row.entity);
            const warnings = [];
            await (0, select_2.selectTransform)({
                apimodel: { main: { kit: { entity: { [ent.name]: ent } } } },
                def: {},
                guide: { entity: { [ent.name]: JSON.parse(row.guide) } },
                warn: (warning) => warnings.push(warning),
            });
            const points = Object.fromEntries(Object.entries(ent.op).map(([name, op]) => [name, op.points.map((point) => ({ o: point.o, q: point.q }))]));
            node_assert_1.default.deepStrictEqual(points, JSON.parse(row.points));
            node_assert_1.default.deepStrictEqual(warnings, JSON.parse(row.warnings));
        });
    }
});
// Each row and, for one whose definition has a top-level security list, the
// row again with that list as what its guide requires, which reads the same.
function guidedRows(rows) {
    return rows.flatMap((row) => 0 < (JSON.parse(row.spec).security?.length ?? 0) && null == JSON.parse(row.guide ?? '{}').require ?
        [row, { ...row, name: row.name + ', its list in the guide', moves: true }] : [row]);
}
function movedList(row, def) {
    const guide = JSON.parse(row.guide ?? '{}');
    const { security, ...bare } = def;
    return row.moves ? { def: bare, guide: { ...guide, require: security } } : { def, guide };
}
(0, node_test_1.describe)('tsv-security', () => {
    const rows = loadTsv('security');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of guidedRows(rows)) {
        (0, node_test_1.test)(row.name, async () => {
            const { def, guide } = movedList(row, await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name }));
            const security = (0, top_2.resolveSecurity)(def, guide);
            node_assert_1.default.deepStrictEqual(security?.scheme ?? null, JSON.parse(row.scheme));
            node_assert_1.default.deepStrictEqual(security?.requirement ?? null, JSON.parse(row.requirement));
            node_assert_1.default.deepStrictEqual((0, top_2.primaryScheme)((0, resolved_1.guidedDef)(def, guide)) ?? null, JSON.parse(row.primary));
        });
    }
});
(0, node_test_1.describe)('tsv-servers', () => {
    const rows = loadTsv('servers');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const warnings = [];
            const apimodel = { main: { kit: {} } };
            await (0, top_2.topTransform)({
                apimodel,
                def: { info: {}, ...JSON.parse(row.def) },
                warn: (warning) => warnings.push(warning),
            });
            node_assert_1.default.deepStrictEqual(apimodel.main.kit.info.servers, JSON.parse(row.servers));
            node_assert_1.default.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings));
        });
    }
});
(0, node_test_1.describe)('tsv-token-target', () => {
    const rows = loadTsv('token-target');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, top_2.tokenTarget)(JSON.parse(row.token), JSON.parse(row.server)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-client-credentials', () => {
    const rows = loadTsv('client-credentials');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of guidedRows(rows)) {
        (0, node_test_1.test)(row.name, async () => {
            const warnings = [];
            const apimodel = { main: { kit: {} } };
            await (0, top_2.topTransform)({
                apimodel,
                ...movedList(row, await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name })),
                warn: (warning) => warnings.push(warning),
            });
            const exchanges = Object.fromEntries(Object.entries(apimodel.main.kit.info.scheme ?? {})
                .filter(([, scheme]) => null != scheme.exchange)
                .map(([name, scheme]) => [name, scheme.exchange]));
            node_assert_1.default.deepStrictEqual(exchanges, JSON.parse(row.exchanges));
            node_assert_1.default.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings));
        });
    }
});
(0, node_test_1.describe)('tsv-ignored-headers', () => {
    const rows = loadTsv('ignored-headers');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name });
            const names = (list) => (list ?? []).map((p) => p.in + ':' + p.name);
            const params = {};
            for (const [path, item] of Object.entries(def.paths)) {
                params[path] = names(item.parameters);
                for (const method of ['get', 'put', 'post', 'delete', 'patch']) {
                    if (null != item[method])
                        params[method.toUpperCase() + ' ' + path] = names(item[method].parameters);
                }
            }
            node_assert_1.default.deepStrictEqual(params, JSON.parse(row.parameters));
            node_assert_1.default.deepStrictEqual(def['x-apidef-ignored-headers'] ?? null, JSON.parse(row.ignored));
            const warnings = [];
            await (0, top_2.topTransform)({
                apimodel: { main: { kit: {} } }, def, warn: (warning) => warnings.push(warning),
            });
            node_assert_1.default.deepStrictEqual(warnings.map((warning) => warning.note).filter((n) => n.startsWith('header parameter')), JSON.parse(row.warnings));
        });
    }
});
(0, node_test_1.describe)('tsv-duplicate-params', () => {
    const rows = loadTsv('duplicate-params');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name });
            const names = (list) => (list ?? []).map((p) => p.in + ':' + p.name);
            const params = {};
            const route = {};
            for (const [path, item] of Object.entries(def.paths)) {
                params[path] = names(item.parameters);
                for (const method of ['get', 'put', 'post', 'delete', 'patch']) {
                    if (null == item[method])
                        continue;
                    params[method.toUpperCase() + ' ' + path] = names(item[method].parameters);
                    route[method.toUpperCase() + ' ' + path] = (0, utility_1.routeParams)(item, item[method])
                        .map((p) => p.in + ':' + p.name + ':' + (p.description ?? ''));
                }
            }
            node_assert_1.default.deepStrictEqual(params, JSON.parse(row.parameters));
            node_assert_1.default.deepStrictEqual(def['x-apidef-duplicate-params'] ?? null, JSON.parse(row.duplicates));
            node_assert_1.default.deepStrictEqual(route, JSON.parse(row.route));
            const warnings = [];
            await (0, top_2.topTransform)({
                apimodel: { main: { kit: {} } }, def, warn: (warning) => warnings.push(warning),
            });
            node_assert_1.default.deepStrictEqual(warnings.map((warning) => warning.note).filter((n) => n.includes('is declared more than once')), JSON.parse(row.warnings));
        });
    }
});
(0, node_test_1.describe)('tsv-info-scalars', () => {
    const rows = loadTsv('info-scalars');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`stringifyInfoScalars(${row.input})`, () => {
            node_assert_1.default.deepStrictEqual((0, top_1.stringifyInfoScalars)(JSON.parse(row.input)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-auth-prefix', () => {
    const rows = loadTsv('auth-prefix');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, top_2.findAuthPrefix)(JSON.parse(row.text)), '' === row.expected ? null : row.expected);
        });
    }
});
(0, node_test_1.describe)('spec-secured-by-default', () => {
    (0, node_test_1.test)('non-empty top-level security', () => {
        node_assert_1.default.strictEqual((0, utility_1.specSecuredByDefault)({ security: [{ bearerAuth: [] }] }), true);
    });
    (0, node_test_1.test)('empty top-level security', () => {
        node_assert_1.default.strictEqual((0, utility_1.specSecuredByDefault)({ security: [] }), false);
    });
    (0, node_test_1.test)('no top-level security', () => {
        node_assert_1.default.strictEqual((0, utility_1.specSecuredByDefault)({}), false);
    });
    (0, node_test_1.test)('null def', () => {
        node_assert_1.default.strictEqual((0, utility_1.specSecuredByDefault)(null), false);
    });
});
(0, node_test_1.describe)('tsv-resolved', () => {
    for (const row of loadTsv('resolved')) {
        (0, node_test_1.test)(row.name, () => {
            const def = JSON.parse(row.def);
            const guide = JSON.parse(row.guide);
            const resolved = (0, resolved_1.makeResolved)('openapi3', def, () => guide);
            const read = () => resolved.operation(row.method, row.path, JSON.parse(row.selector) || undefined);
            if (row.error)
                node_assert_1.default.throws(read, new RegExp(row.error));
            else
                node_assert_1.default.deepStrictEqual(JSON.parse(JSON.stringify(read() ?? null)), JSON.parse(row.expected));
            node_assert_1.default.equal(JSON.stringify(def), row.def);
        });
    }
});
(0, node_test_1.describe)('tsv-ref-count', () => {
    const rows = loadTsv('ref-count');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name });
            node_assert_1.default.deepStrictEqual((0, refcount_1.countRefs)(def), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('countRefs terminates on a graph', () => {
    (0, node_test_1.test)('a plain self-cycle holds no references', () => {
        const plain = { name: 'p' };
        plain.self = plain;
        node_assert_1.default.deepStrictEqual((0, refcount_1.countRefs)({ paths: { '/p': plain } }), {});
    });
    (0, node_test_1.test)('a plain cycle is expanded once, so its reference counts once', () => {
        const plain = { ref: { 'x-ref': '#/components/schemas/A' } };
        plain.self = plain;
        const def = { paths: { '/p': plain }, components: { schemas: { A: {} } } };
        node_assert_1.default.deepStrictEqual((0, refcount_1.countRefs)(def), { '#/components/schemas/A': 1 });
    });
    (0, node_test_1.test)('a reference that holds itself counts once', () => {
        const a = { 'x-ref': '#/components/schemas/A' };
        a.self = a;
        const def = { components: { schemas: { A: a } } };
        node_assert_1.default.deepStrictEqual((0, refcount_1.countRefs)(def), { '#/components/schemas/A': 1 });
    });
    (0, node_test_1.test)('a count saturates at the cap', () => {
        const levels = 40;
        const schemas = { [`L${levels}`]: { type: 'object' } };
        for (let i = levels - 1; 0 <= i; i--) {
            const ref = `#/components/schemas/L${i + 1}`;
            schemas[`L${i}`] = { properties: { a: { $ref: ref }, b: { $ref: ref } } };
        }
        const counts = (0, refcount_1.countRefs)({ components: { schemas } });
        node_assert_1.default.strictEqual(counts[`#/components/schemas/L${levels}`], refcount_1.REFCOUNT_CAP);
    });
});
(0, node_test_1.describe)('tsv-human-title', () => {
    for (const row of loadTsv('human-title')) {
        (0, node_test_1.test)(row.input || 'empty', () => {
            node_assert_1.default.strictEqual((0, utility_1.humanTitle)(row.input), row.expected);
        });
    }
});
(0, node_test_1.describe)('tsv-guide-migrate', () => {
    for (const row of loadTsv('guide-migrate')) {
        (0, node_test_1.test)(row.name, () => {
            const src = JSON.parse(row.src);
            const includes = (0, guide_1.migrateGuideIncludes)(src, row.prefix);
            node_assert_1.default.strictEqual(includes, JSON.parse(row.includes));
            node_assert_1.default.strictEqual((0, guide_1.prefixGuideInclude)(src, row.prefix), JSON.parse(row.prefixed));
            node_assert_1.default.strictEqual((0, guide_1.prefixGuideInclude)(includes, row.prefix), JSON.parse(row.both));
        });
    }
});
(0, node_test_1.describe)('tsv-guide-conflict', () => {
    for (const row of loadTsv('guide-conflict')) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, guide_1.findConflict)(JSON.parse(row.src)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-base-guide-header', () => {
    for (const row of loadTsv('base-guide-header')) {
        (0, node_test_1.test)(row.prefix || 'no prefix', () => {
            node_assert_1.default.deepStrictEqual((0, guide_1.baseGuideHeader)(row.prefix), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-own-model-file', () => {
    for (const row of loadTsv('own-model-file')) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual((0, utility_1.ownModelFile)(row.kind, JSON.parse(row.src)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-guide-quote', () => {
    for (const row of loadTsv('guide-quote')) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.strictEqual(JSON.stringify(JSON.parse(row.input)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-parse-resolve', () => {
    const rows = loadTsv('parse-resolve');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', JSON.parse(row.spec), { file: row.name });
            let node = def;
            for (const part of JSON.parse(row.select)) {
                node = '#keys' === part ? Object.keys(node).sort() :
                    null == node || 'object' !== typeof node ? undefined : node[part];
            }
            node_assert_1.default.deepStrictEqual(JSON.parse(JSON.stringify(node ?? null)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-normalize-path-keys', () => {
    for (const row of loadTsv('normalize-path-keys')) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, parse_1.normalizePathKeys)(JSON.parse(row.keys)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-colon-path-keys', () => {
    for (const row of loadTsv('colon-path-keys')) {
        (0, node_test_1.test)(row.name, () => {
            const paths = JSON.parse(row.paths);
            const next = (0, parse_1.colonPathKeys)(paths);
            const renamed = {};
            Object.keys(paths).forEach((path, i) => { renamed[path] = next[i]; });
            node_assert_1.default.deepStrictEqual(renamed, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-sort-order', () => {
    for (const row of loadTsv('sort-order')) {
        (0, node_test_1.test)(row.name, () => {
            const obj = {};
            for (const key of JSON.parse(row.keys))
                obj[key] = 1;
            node_assert_1.default.deepStrictEqual((0, utility_1.sortedKeys)(obj), JSON.parse(row.expected));
        });
    }
});
// The spec file is read as UTF-8 text; Go decodes it to the same string.
(0, node_test_1.describe)('tsv-utf8-decode', () => {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-utf8-'));
    (0, node_test_1.after)(() => Fs.rmSync(dir, { recursive: true, force: true }));
    const log = { error: () => undefined };
    for (const row of loadTsv('utf8-decode')) {
        (0, node_test_1.test)(row.name, () => {
            const file = Path.join(dir, 'def.yaml');
            Fs.writeFileSync(file, Buffer.from(row.hex, 'hex'));
            node_assert_1.default.strictEqual((0, utility_1.loadFile)(file, 'def', Fs, log), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-request-body', () => {
    const rows = loadTsv('request-body');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const media = '' === row.media ? undefined : row.media;
            node_assert_1.default.deepStrictEqual((0, body_1.requestBody)(JSON.parse(row.def), 'POST', '/x', media) ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-body-fields', () => {
    const rows = loadTsv('body-fields');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const media = '' === row.media ? undefined : row.media;
            node_assert_1.default.deepStrictEqual((0, body_1.bodyFields)(JSON.parse(row.def), JSON.parse(row.point), media) ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-body-requires', () => {
    const rows = loadTsv('body-requires');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const media = '' === row.media ? undefined : row.media;
            const def = JSON.parse(row.def);
            const point = JSON.parse(row.point);
            point.bf = (0, body_1.bodyFields)(def, point, media);
            node_assert_1.default.deepStrictEqual((0, field_1.bodyRequires)(def, point, media) ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-no-body', () => {
    const rows = loadTsv('no-body');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const media = '' === row.media ? undefined : row.media;
            node_assert_1.default.strictEqual((0, body_1.declaresNoBody)(JSON.parse(row.def), row.method, row.path, media), JSON.parse(row.expected));
        });
    }
});
// The package root types a point's bodies, and the schema keeps them.
(0, node_test_1.describe)('tsv-point-body', () => {
    const schema = Fs.readFileSync(Path.join(__dirname, '..', '..', 'model', 'apidef.aontu'), 'utf8');
    const rows = loadTsv('point-body');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const point = JSON.parse(row.point);
            const unified = new aontu_1.Aontu().generate(schema + '\nmain:kit:entity:upload:op:create:' +
                JSON.stringify({ name: 'create', points: [point] })).main.kit.entity.upload.op.create.points[0];
            const request = unified.rb;
            const response = unified.rs;
            const declared = unified.bf;
            const required = unified.br;
            const bodiless = unified.nb;
            node_assert_1.default.deepStrictEqual(JSON.parse(JSON.stringify({ rb: request, bf: declared, br: required, nb: bodiless, rs: response })), JSON.parse(row.expected));
            const kinds = [request, response].filter((body) => null != body).map((body) => body.kind);
            const fields = [...(request?.fields ?? []), ...(response?.fields ?? [])];
            node_assert_1.default.deepStrictEqual([kinds, fields], [
                [point.rb, point.rs].filter((body) => null != body).map((body) => body.kind),
                [...(point.rb?.fields ?? []), ...(point.rs?.fields ?? [])]
            ]);
        });
    }
});
(0, node_test_1.describe)('tsv-file-point', () => {
    const rows = loadTsv('file-point');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const def = JSON.parse(row.def);
            const methods = Object.keys(def.paths[row.path]).map((method) => method.toUpperCase());
            const guide = (0, file_1.binarySlot)(def, row.path, methods, JSON.parse(row.record), row.action) ?? null;
            const binary = null == guide ? null : { ...guide, ...JSON.parse(row.author) };
            const bn = {};
            for (const method of methods.filter((method) => 'HEAD' !== method)) {
                bn[method] = (0, file_1.pointBinary)(method, (0, body_1.requestBody)(def, method, row.path), (0, body_1.responseBody)(def, method, row.path), binary) ?? null;
            }
            node_assert_1.default.deepStrictEqual({ guide, bn }, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-link', () => {
    const rows = loadTsv('link');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const guide = (0, link_1.answerLinks)(JSON.parse(row.def), row.method, row.path, row.res || undefined, row.action || undefined) ?? null;
            const link = { ...guide };
            for (const [url, facts] of Object.entries(JSON.parse(row.author))) {
                link[url] = { ...link[url], ...facts };
            }
            const bn = (0, link_1.pointLinks)({ op: { load: { method: row.method, link } } }, { m: row.method, o: row.path }) ?? null;
            node_assert_1.default.deepStrictEqual({ guide, bn }, JSON.parse(row.expected));
        });
    }
});
// What guide.aontu adds: a map joins the heuristic's, any other value replaces it.
function authored(base, own) {
    const isMap = (one) => null != one && 'object' === typeof one && !Array.isArray(one);
    return !isMap(base) || !isMap(own) ? own :
        { ...base, ...Object.fromEntries(Object.entries(own).map(([key, value]) => [key, authored(base[key], value)])) };
}
// Each entity's session, in the guide as the heuristic writes it and in the
// model, with what is said about it.
(0, node_test_1.describe)('tsv-parts', () => {
    const rows = loadTsv('parts');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    const sessions = (entities) => Object.fromEntries(Object.entries(entities)
        .filter(([, one]) => null != one.session).map(([name, one]) => [name, one.session]));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = JSON.parse(row.def);
            const entity = JSON.parse(row.guide);
            for (const name of Object.keys(entity))
                entity[name].name = name;
            (0, link_1.markLinks)({ entity }, def);
            (0, parts_1.markParts)({ entity }, def);
            const found = { guide: sessions(entity) };
            const guide = { entity: authored(entity, JSON.parse(row.author)) };
            const errors = (0, parts_1.partsErrors)(guide);
            if (0 < errors.length) {
                found.errors = errors;
            }
            else {
                const notes = [];
                const log = { debug: () => { }, info: () => { }, warn: () => { } };
                const ctx = {
                    def, guide, log, warn: (warning) => notes.push(warning.note),
                    apimodel: { main: { kit: { info: {}, entity: {}, flow: {} } } },
                };
                for (const step of [entity_1.entityTransform, operation_1.operationTransform, args_1.argsTransform, body_1.bodyTransform, select_2.selectTransform]) {
                    await step(ctx);
                }
                found.model = sessions(ctx.apimodel.main.kit.entity);
                found.notes = notes.filter((note) => note.startsWith('Session '));
            }
            node_assert_1.default.deepStrictEqual(JSON.parse(JSON.stringify(found)), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-session', () => {
    const rows = loadTsv('session');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, file_1.sessionDialect)(row.method, JSON.parse(row.media), JSON.parse(row.headers)) ?? null, JSON.parse(row.expected));
        });
    }
});
function permutations(items) {
    if (items.length < 2)
        return [items];
    return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}
(0, node_test_1.describe)('tsv-sort-points', () => {
    const rows = loadTsv('sort-points');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const expected = JSON.parse(row.expected);
            for (const order of permutations(JSON.parse(row.points))) {
                const mop = { points: order.map((q) => ({ q })) };
                (0, select_1.sortPoints)(mop);
                node_assert_1.default.deepStrictEqual(mop.points.map((point) => point.q), expected);
            }
        });
    }
});
// Expected holds each point's path, or field, and its action; a path named twice has its method.
(0, node_test_1.describe)('tsv-shared-selectors', () => {
    const rows = loadTsv('shared-selectors');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const points = JSON.parse(row.points);
            const mop = { name: row.op, points };
            const once = (o) => 1 === points.filter((point) => o === point.o).length;
            (0, select_1.sortPoints)(mop);
            (0, select_1.separateSelectors)({ def: JSON.parse(row.def) }, { name: row.entity }, mop);
            node_assert_1.default.deepStrictEqual(mop.points.map(({ m, o, q }) => [once(o) ? o : o + ' ' + m, q.$action ?? null]), JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-response-body', () => {
    const rows = loadTsv('response-body');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const media = '' === row.media ? undefined : row.media;
            node_assert_1.default.deepStrictEqual((0, body_1.responseBody)(JSON.parse(row.def), 'GET', '/x', media) ?? null, JSON.parse(row.expected));
        });
    }
});
// The body pass reads a point's media from its own op's guide entry.
(0, node_test_1.describe)('tsv-body-guide', () => {
    const rows = loadTsv('body-guide');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const ent = JSON.parse(row.entity);
            await (0, body_1.bodyTransform)({
                apimodel: { main: { kit: { entity: { [ent.name]: ent } } } },
                def: JSON.parse(row.def),
                guide: { entity: { [ent.name]: JSON.parse(row.guide) } },
            });
            const points = Object.fromEntries(Object.entries(ent.op).map(([name, op]) => [name, op.points.map((point) => ({
                    ...(null == point.rb ? {} : { rb: point.rb.media }),
                    ...(null == point.rs ? {} : { rs: point.rs.media }),
                }))]));
            node_assert_1.default.deepStrictEqual(points, JSON.parse(row.points));
        });
    }
});
// A point from its route: the placeholders are its params, in the order the
// model sorts them, unless the row lists them.
function flowPoint(spec) {
    const { path, params, rename, action, rb, rs, bn, a } = 'string' === typeof spec ? { path: spec } : spec;
    const s = path.split('/').filter((part) => '' !== part).map((part) => part.startsWith('{') ? { var: part.slice(1, -1) } : { lit: part });
    const names = params ?? s.filter((seg) => null != seg.var).map((seg) => seg.var).sort();
    return {
        s,
        g: { params: names.map((n) => ({ n, k: 'param', r: true, t: '`$STRING`' })) },
        ...(null == rename ? {} : { r: { param: rename } }),
        ...(null == action ? {} : { q: { exist: [], $action: action } }),
        ...(null == rb ? {} : { rb: 'string' === typeof rb ? { kind: rb } : rb }),
        ...(null == rs ? {} : { rs: 'string' === typeof rs ? { kind: rs } : rs }),
        ...(null == bn ? {} : { bn }),
        ...(null == a ? {} : { a }),
    };
}
(0, node_test_1.describe)('tsv-flow-step', () => {
    const rows = loadTsv('flow-step');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`flowstepTransform(${row.ops.slice(0, 60)})`, async () => {
            const op = Object.fromEntries(Object.entries(JSON.parse(row.ops)).map(([name, points]) => [name, { name, points: points.map(flowPoint) }]));
            // A field is a string unless the row gives its type.
            const fields = Object.fromEntries(JSON.parse(row.fields).map((field) => 'string' === typeof field ? [field, { n: field, t: '`$STRING`' }] : [field.n, field]));
            const flow = { name: 'BasicThingFlow', entity: 'thing', kind: 'basic', step: [] };
            await (0, flowstep_1.flowstepTransform)({
                apimodel: { main: { kit: {
                            entity: { thing: { name: 'thing', fields, op } },
                            flow: { BasicThingFlow: flow },
                        } } },
                guide: {},
                log: { debug: () => undefined },
            });
            node_assert_1.default.deepStrictEqual(flow.step.map((step) => ({
                ...(false === step.a ? { a: false } : {}),
                o: step.o,
                ...(0 < Object.keys(step.m).length ? { m: step.m } : {}),
                ...(0 < Object.keys(step.d).length ? { d: step.d } : {}),
                ...(null == step.i.textfield ? {} : { tf: step.i.textfield }),
                ...('load' === step.o && !step.v.some((v) => 'TextFieldMark' === v.apply) ?
                    { mark: false } : {}),
            })), JSON.parse(row.expected));
        });
    }
});
// An entity's file flow, from its routes: null when it gets none.
(0, node_test_1.describe)('tsv-flow-file-step', () => {
    const rows = loadTsv('flow-file-step');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const op = Object.fromEntries(Object.entries(JSON.parse(row.ops)).map(([name, points]) => [name, { name, points: points.map(flowPoint) }]));
            const kit = {
                entity: { thing: { name: 'thing', fields: {}, op, ...JSON.parse(row.entity) } },
                flow: {},
            };
            const ctx = {
                apimodel: { main: { kit } },
                guide: { entity: { thing: {} } },
                log: { debug: () => undefined },
            };
            await (0, flow_1.flowTransform)(ctx);
            await (0, flowstep_1.flowstepTransform)(ctx);
            node_assert_1.default.deepStrictEqual(Object.keys(kit.flow).sort(), ['BasicThingFlow', ...('null' === row.expected ? [] : ['FileThingFlow'])]);
            const flow = kit.flow.FileThingFlow;
            node_assert_1.default.deepStrictEqual(null == flow ? null : flow.step.map((step) => ({
                ...(false === step.a ? { a: false } : {}),
                o: step.o,
                ...(0 < Object.keys(step.m).length ? { m: step.m } : {}),
                ...(null == step.f ? {} : { f: step.f }),
            })), JSON.parse(row.expected));
            if (null != flow) {
                node_assert_1.default.deepStrictEqual([flow.entity, flow.kind], ['thing', 'file']);
            }
        });
    }
});
(0, node_test_1.describe)('tsv-flow-file-content', () => {
    const rows = loadTsv('flow-file-content');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(`${row.content} ${row.size} ${row.seed}`, () => {
            const out = (0, flowstep_1.fileContent)(row.content, Number(row.size), Number(row.seed));
            node_assert_1.default.strictEqual('text' === row.content ? JSON.stringify(out) : Buffer.from(out).toString('hex'), row.expected);
        });
    }
    (0, node_test_1.test)('carries what breaks a naive encoder', () => {
        const bytes = Buffer.from((0, flowstep_1.fileContent)('bytes', 512, 1));
        for (const hex of ['0000', 'ffff', '0d0d', '0a0a', '2222', '2d2d']) {
            node_assert_1.default.ok(bytes.toString('hex').match(new RegExp('^(..)*' + hex)), hex);
        }
        const text = (0, flowstep_1.fileContent)('text', 192, 1);
        for (const part of ['\n\n', '""', '--']) {
            node_assert_1.default.ok(text.includes(part), JSON.stringify(part));
        }
    });
});
(0, node_test_1.describe)('tsv-flow-textfield', () => {
    const rows = loadTsv('flow-textfield');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const op = Object.fromEntries(Object.entries({
                create: '/things', update: '/things/{id}', load: '/things/{id}',
            }).map(([name, path]) => [name, { name, points: [flowPoint(path)] }]));
            const fields = Object.fromEntries(JSON.parse(row.fields).map((f) => [f.n, f]));
            const flow = { name: 'BasicThingFlow', entity: 'thing', kind: 'basic', step: [] };
            const id = '' === row.id ? undefined : JSON.parse(row.id);
            await (0, flowstep_1.flowstepTransform)({
                apimodel: { main: { kit: {
                            entity: { thing: { name: 'thing', fields, op, id } },
                            flow: { BasicThingFlow: flow },
                        } } },
                guide: {},
                log: { debug: () => undefined },
            });
            const update = flow.step.find((step) => 'update' === step.o);
            node_assert_1.default.strictEqual(update?.i.textfield ?? null, JSON.parse(row.expected));
        });
    }
});
// The field an update marks, from what its body and the answers declare.
(0, node_test_1.describe)('tsv-flow-mark', () => {
    const rows = loadTsv('flow-mark');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const said = (cell) => '' === cell ? undefined : JSON.parse(cell);
            const holds = (schema) => null == schema ? {} : { content: { 'application/json': { schema } } };
            const own = [{ m: 'GET', o: '/things/{id}', answer: said(row.load) },
                { m: 'PUT', o: '/things/{id}', body: said(row.body), answer: said(row.update) }];
            const other = said(row.other) ?? [];
            const routes = [...other.filter(({ o }) => o.includes('{id}')), ...own,
                ...other.filter(({ o }) => !o.includes('{id}'))];
            const points = (method) => routes.filter(({ m }) => m === method)
                .map(({ m, o }) => ({ ...flowPoint(o), k: 'http', m, o }));
            const ment = { name: 'thing', fields: {}, op: {
                    load: { name: 'load', points: points('GET') },
                    update: { name: 'update', points: points('PUT') },
                } };
            const flow = { name: 'BasicThingFlow', entity: 'thing', kind: 'basic', step: [] };
            const def = { paths: {} };
            for (const { m, o, body, answer } of routes) {
                def.paths[o] = { ...def.paths[o], [m.toLowerCase()]: {
                        ...(null == body ? {} : { requestBody: holds(body) }), responses: { 200: holds(answer) },
                    } };
            }
            const ctx = {
                apimodel: { main: { kit: { entity: { thing: ment }, flow: { BasicThingFlow: flow } } } },
                def, guide: {}, log: { debug: () => undefined },
            };
            await (0, field_1.fieldTransform)(ctx);
            await (0, flowstep_1.flowstepTransform)(ctx);
            node_assert_1.default.strictEqual(flow.step.find((step) => 'update' === step.o).i.textfield ?? null, JSON.parse(row.expected));
        });
    }
});
(0, node_test_1.describe)('tsv-guide-security', () => {
    const rows = loadTsv('guide-security');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of guidedRows(rows)) {
        (0, node_test_1.test)(row.name, async () => {
            const spec = JSON.parse(row.spec);
            const given = movedList(row, true === spec.graphql ? spec :
                await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name }));
            const opts = '' === row.option ? {} : { auth: JSON.parse(row.option) };
            const apimodel = { main: { kit: {} } };
            await (0, top_2.topTransform)({ apimodel, ...given, opts, warn: () => undefined });
            node_assert_1.default.deepStrictEqual(apimodel.main.kit.info.scheme ?? null, JSON.parse(row.scheme));
            node_assert_1.default.deepStrictEqual(apimodel.main.kit.info.requirement ?? null, JSON.parse(row.requirement));
            node_assert_1.default.deepStrictEqual(apimodel.main.kit.info.auth ?? null, '' === row.auth ? null : JSON.parse(row.auth));
        });
    }
});
// One point per route, on entity `item`, under an op named for the method,
// so a row's guide corrects a point as `item: path: <route>: op: <method>`.
(0, node_test_1.describe)('tsv-credential', () => {
    const rows = loadTsv('credential');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of guidedRows(rows)) {
        (0, node_test_1.test)(row.name, async () => {
            const spec = JSON.parse(row.spec);
            const { def, guide } = movedList(row, true === spec.graphql ? spec :
                await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name }));
            const opts = '' === row.option ? {} : { auth: JSON.parse(row.option) };
            const apimodel = { main: { kit: {} } };
            await (0, top_2.topTransform)({ apimodel, def, guide, opts, warn: () => undefined });
            const routes = Object.keys((0, resolved_1.operationIndex)(def));
            const op = {};
            for (const route of routes) {
                const [m, o] = [route.slice(0, route.indexOf(' ')), route.slice(route.indexOf(' ') + 1)];
                const name = m.toLowerCase();
                op[name] = op[name] ?? { name, points: [] };
                op[name].points.push({ m, o });
            }
            apimodel.main.kit.entity = { item: { name: 'item', op } };
            await (0, contract_1.contractTransform)({ apimodel, def, guide });
            const points = Object.fromEntries(Object.values(op).flatMap((o) => o.points)
                .map((point) => [point.m + ' ' + point.o, point.cr]));
            const info = apimodel.main.kit.info;
            node_assert_1.default.deepStrictEqual(points, JSON.parse(row.points));
            node_assert_1.default.deepStrictEqual(info.credential, JSON.parse(row.counts));
            node_assert_1.default.deepStrictEqual(info.auth ?? null, '' === row.auth ? null : JSON.parse(row.auth));
            if (false === info.auth) {
                node_assert_1.default.deepStrictEqual(Object.values(points).filter((cr) => 'none' !== cr), []);
                node_assert_1.default.strictEqual(info.credential.none, routes.length);
            }
        });
    }
});
(0, node_test_1.describe)('tsv-credential-headers', () => {
    const rows = loadTsv('credential-headers');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            const headers = (0, credential_1.credentialHeaders)(JSON.parse(row.schemes), JSON.parse(row.security));
            node_assert_1.default.deepStrictEqual(Object.fromEntries(headers), JSON.parse(row.expected));
        });
    }
});
// One point per route, as in tsv-credential; a route without servers has no sv key.
(0, node_test_1.describe)('tsv-point-servers', () => {
    const rows = loadTsv('point-servers');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const spec = JSON.parse(row.spec);
            const def = true === spec.graphql ? spec :
                await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name });
            const apimodel = { main: { kit: {} } };
            await (0, top_2.topTransform)({ apimodel, def, guide: {}, warn: () => undefined });
            const op = {};
            for (const route of Object.keys((0, resolved_1.operationIndex)(def))) {
                const [m, o] = [route.slice(0, route.indexOf(' ')), route.slice(route.indexOf(' ') + 1)];
                const name = m.toLowerCase();
                op[name] = op[name] ?? { name, points: [] };
                op[name].points.push({ m, o });
            }
            apimodel.main.kit.entity = { item: { name: 'item', op } };
            const warnings = [];
            await (0, contract_1.contractTransform)({
                apimodel, def, guide: {}, warn: (warning) => warnings.push(warning.note),
            });
            const points = Object.values(op).flatMap((o) => o.points);
            for (const point of points) {
                node_assert_1.default.ok(!('sv' in point) || (Array.isArray(point.sv) && 0 < point.sv.length), point.m + ' ' + point.o + ' holds an empty sv');
            }
            node_assert_1.default.deepStrictEqual(Object.fromEntries(points.map((point) => [point.m + ' ' + point.o, point.sv ?? null])), JSON.parse(row.points));
            node_assert_1.default.deepStrictEqual(warnings, JSON.parse(row.warnings));
        });
    }
});
(0, node_test_1.describe)('tsv-guide-servers', () => {
    const rows = loadTsv('guide-servers');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const warnings = [];
            const apimodel = { main: { kit: {} } };
            await (0, top_2.topTransform)({
                apimodel,
                def: { info: {}, ...JSON.parse(row.def) },
                guide: JSON.parse(row.guide),
                warn: (warning) => warnings.push(warning),
            });
            node_assert_1.default.deepStrictEqual(apimodel.main.kit.info.servers, JSON.parse(row.servers));
            node_assert_1.default.deepStrictEqual(warnings.map((warning) => warning.note), JSON.parse(row.warnings));
        });
    }
});
(0, node_test_1.describe)('tsv-guide-declaration-errors', () => {
    const rows = loadTsv('guide-declaration-errors');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, async () => {
            const def = await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name });
            node_assert_1.default.deepStrictEqual((0, top_2.guideDeclarationErrors)(JSON.parse(row.guide), def), JSON.parse(row.errors));
        });
    }
});
(0, node_test_1.describe)('tsv-leave-out', () => {
    const rows = loadTsv('leave-out');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of guidedRows(rows)) {
        (0, node_test_1.test)(row.name, async () => {
            const spec = JSON.parse(row.spec);
            const { def, guide } = movedList(row, true === spec.graphql ? spec :
                await (0, parse_1.parse)('OpenAPI', row.spec, { file: row.name }));
            node_assert_1.default.deepStrictEqual((0, leave_1.leftOut)(def, guide, (0, top_2.declaresScheme)(def, guide)), JSON.parse(row.routes));
            const apimodel = { main: { kit: {} } };
            await (0, top_2.topTransform)({ apimodel, def, guide, opts: {}, warn: () => undefined });
            node_assert_1.default.deepStrictEqual(apimodel.main.kit.info.leave ?? null, JSON.parse(row.counts));
        });
    }
});
(0, node_test_1.describe)('tsv-template-tokens', () => {
    const rows = loadTsv('template-tokens');
    (0, node_test_1.test)('has rows', () => node_assert_1.default.ok(0 < rows.length));
    for (const row of rows) {
        (0, node_test_1.test)(row.name, () => {
            node_assert_1.default.deepStrictEqual((0, top_2.templateTokens)(JSON.parse(row.template)), JSON.parse(row.tokens));
        });
    }
});
//# sourceMappingURL=tsv.test.js.map