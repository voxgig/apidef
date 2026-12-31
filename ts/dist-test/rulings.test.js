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
// The maintainer's classification rulings: each fixture shows one, and the
// guide must classify it as ruled.
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const Path = __importStar(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const util_1 = require("@voxgig/util");
const apidef_1 = require("../dist/apidef");
const utility_1 = require("../dist/utility");
const DEFDIR = Path.join(__dirname, '..', 'test', 'def');
const SILENT = (0, util_1.Pino)({ level: 'silent' });
const staged = [];
async function guide(def, strategy) {
    return (await build(def, strategy, false)).guide;
}
async function build(def, strategy, transformers, over = {}) {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'apidef-rulings-'));
    staged.push(dir);
    const folder = Path.join(dir, 'model');
    Fs.mkdirSync(Path.join(folder, 'guide'), { recursive: true });
    Fs.mkdirSync(Path.join(dir, 'def'));
    Fs.copyFileSync(Path.join(DEFDIR, def), Path.join(dir, 'def', def));
    if (null != over.shared) {
        Fs.writeFileSync(Path.join(folder, 'guide', 'shared.aontu'), over.shared);
    }
    Fs.writeFileSync(Path.join(folder, 'guide', 'guide.aontu'), (over.head ?? '@"@voxgig/apidef/model/guide.aontu"\n@"./base-guide.aontu"\n') +
        (over.entry ?? ''));
    const build = await apidef_1.ApiDef.makeBuild({ folder, strategy });
    const bres = await build({ name: 'rulings', def }, {
        log: over.log ?? SILENT,
        spec: {
            base: folder,
            buildargs: {
                apidef: {
                    ctrl: {
                        step: {
                            parse: true, guide: true, transformers, builders: false, generate: false,
                        }
                    }
                }
            }
        }
    }, {});
    node_assert_1.default.strictEqual(bres.ok, true, def + ': ' + String(bres.err?.message));
    return bres;
}
// The entity and operation of each route, keyed `METHOD path`.
function owners(g) {
    const out = {};
    for (const [ename, ent] of Object.entries(g.entity)) {
        for (const [p, gp] of Object.entries(ent.path ?? {})) {
            for (const [opname, op] of Object.entries(gp.op ?? {})) {
                const actions = Object.keys((0, utility_1.activeActions)(gp.action)).sort();
                out[op.method + ' ' + p] = ename + ' ' + opname + (0 < actions.length ? ' ' + actions.join(',') : '');
            }
        }
    }
    return out;
}
const RULINGS = [
    {
        def: 'tag-noun-def.json',
        expect: {
            'GET /drawers/': 'drawer list',
            'POST /drawers/': 'drawer create',
            'GET /drawers/{drawer_id}': 'drawer load',
            'DELETE /drawers/{drawer_id}': 'drawer remove',
            'GET /catalog-data/regions/spots/{spotsId}': 'spot load',
            'GET /{id}': 'thing load',
        },
    },
    {
        def: 'wrapper-cmp-def.json',
        expect: {
            'GET /widgets': 'widget list',
            'POST /widgets': 'widget create',
            'GET /widgets/{id}': 'widget load',
            'DELETE /widgets/{id}': 'widget remove',
            'GET /widgets/{id}/file': 'widget load file',
        },
    },
    {
        def: 'key-param-def.json',
        expect: {
            'GET /s': 'shelf list',
            'POST /s': 'shelf create',
            'GET /s/{shelf}': 'shelf load',
            'PATCH /s/{shelf}': 'shelf patch',
            'DELETE /s/{shelf}': 'shelf remove',
            'GET /s/{shelf}/k': 'book list',
            'GET /s/{shelf}/k/{book}': 'book load',
        },
    },
    {
        def: 'placeholder-ext-def.json',
        expect: {
            'GET /pets.{format}': 'pet list',
            'GET /pets/names.{format}': 'name list',
            'GET /toys.{format}': 'toy list',
        },
    },
    {
        def: 'sub-read-def.json',
        expect: {
            'GET /stores': 'store list',
            'GET /stores/{id}': 'store load',
            'GET /stores/{id}/status': 'store load status',
            'GET /stores/{id}/profile': 'profile load',
        },
    },
    {
        def: 'projection-def.json',
        expect: {
            'GET /owners': 'owner list',
            'GET /owners/{id}': 'owner load',
            'GET /owners/{id}/nick_names': 'owner load nick_name',
            'GET /owners/{id}/pets': 'pet list',
        },
    },
    {
        def: 'command-def.json',
        expect: {
            'POST /#Action=StartSession': 'session create start',
            'GET /keys': 'key list',
            'POST /keys/{keyName}/requestTicket': 'ticket create',
            'GET /account': 'account load',
            'POST /account': 'account create',
            'POST /devices/v2/add-device': 'add_device create',
        },
    },
    {
        def: 'post-read-def.json',
        expect: {
            'POST /listSavedCards': 'saved_card list',
            'GET /things': 'thing list',
            'POST /things/search': 'thing list search',
            'POST /things/count': 'thing create count',
        },
    },
    {
        def: 'module-affix-def.json',
        expect: {
            'GET /v1/GadgetsApi': 'gadget list',
            'POST /v1/GadgetsApi': 'gadget create',
            'GET /v1/GadgetsApi/{serial}': 'gadget load',
            'DELETE /v1/GadgetsApi/{serial}': 'gadget remove',
            'POST /v1/GadgetsApi/Find': 'gadget list find',
            'GET /v1/BadgesApi/Active/{serial}': 'badge load',
        },
    },
    {
        def: 'prefix-tag-def.json',
        expect: {
            'GET /alerts/deviceSubscriptions': 'device_subscription list',
            'POST /alerts/deviceSubscriptions': 'device_subscription create',
            'GET /alerts/deviceSubscriptions/{device_id}': 'device_subscription load',
            'DELETE /alerts/deviceSubscriptions/{device_id}': 'device_subscription remove',
            'GET /tiles': 'tile list',
            'GET /tiles/{tile_id}': 'tile load',
            'GET /tiles/random': 'tile load random',
            'GET /member/{member_id}/fans': 'member load fan',
        },
    },
    {
        def: 'body-media-def.json',
        expect: {
            'POST /#Action=StartSession': 'session create start',
            'GET /#Action=StartSession': 'session load start',
            'GET /keys': 'key list',
            'POST /keys/{keyName}/requestTicket': 'ticket create',
            'POST /signin/{service_id}/{account}/authenticate': 'authenticate create',
        },
    },
    {
        def: 'path-syntax-def.json',
        expect: {
            'GET /api/notes{fileExtension}': 'note list',
            'GET /{sheetName}{fileExtension}': 'sheet load',
            'GET /search/localSearch/.{ext}': 'local_search list',
            'GET /widgets': 'widget list',
            'GET /widgets/{id}': 'widget load',
            'POST /widgets?desc=html': 'widget create',
        },
    },
    {
        def: 'record-name-def.json',
        expect: {
            'GET /s/{shelf}': 'shelf load',
            'GET /s/{shelf}/acl': 'shelf_access_control list',
            'POST /s/{shelf}/acl': 'shelf_access_control create',
            'GET /s/{shelf}/acl/{entity}': 'shelf_access_control load',
            'PUT /s/{shelf}/acl/{entity}': 'shelf_access_control update',
            'DELETE /s/{shelf}/acl/{entity}': 'shelf_access_control remove',
            'GET /farms/{farmId}/croptypes': 'croptype list',
            'GET /farms/{farmId}/croptypes/{code}': 'croptype load',
        },
    },
    {
        def: 'deep-view-def.json',
        expect: {
            'GET /teams': 'team list',
            'GET /teams/{teamId}': 'team load',
            'GET /meta/teams/{teamId}/sync/billing/status': 'team load sync_billing_status',
            'GET /node-eu/{account}/status': 'node_eu load status',
            'GET /hosts/{host_id}/statistics': 'host_statistic list',
        },
    },
    {
        def: 'embedded-def.json',
        expect: {
            'GET /owners/{id}': 'owner load',
            'GET /owners/{id}/pets': 'owner_pet list',
            'GET /term.json/{term}': 'term load',
            'GET /term.json/{term}/meanings': 'term list meaning',
        },
    },
    {
        def: 'shared-record-def.json',
        expect: {
            'GET /s/{shelf}': 'shelf load',
            'GET /s/{shelf}/k/{book}': 'book load',
            'GET /s/{shelf}/defaultBookAcl': 'book_access_control list default_book_acl',
            'POST /s/{shelf}/defaultBookAcl': 'book_access_control create default_book_acl',
            'GET /s/{shelf}/defaultBookAcl/{entity}': 'book_access_control load default_book_acl',
            'DELETE /s/{shelf}/defaultBookAcl/{entity}': 'book_access_control remove default_book_acl',
            'GET /s/{shelf}/k/{book}/acl': 'book_access_control list acl',
            'POST /s/{shelf}/k/{book}/acl': 'book_access_control create acl',
            'GET /s/{shelf}/k/{book}/acl/{entity}': 'book_access_control load acl',
            'PUT /s/{shelf}/k/{book}/acl/{entity}': 'book_access_control update acl',
        },
    },
    {
        def: 'verb-result-def.json',
        expect: {
            'GET /farms/{farmId}/croptypes': 'croptype list',
            'GET /farms/{farmId}/croptypes/{code}': 'croptype load',
            'GET /farms/{farmId}/croptypes/$count': 'croptype load count',
            'GET /farms/{farmId}/barns': 'barn list',
            'GET /farms/{farmId}/barns/$count': 'barn load count',
            'GET /tasks/{id}': 'task load',
            'POST /tasks/{id}/cancel': 'task create cancel',
        },
    },
    {
        def: 'verb-phrase-def.json',
        expect: {
            'GET /s/{shelf}': 'shelf load',
            'POST /s/{shelf}/lockLendingPolicy': 'shelf create lock_lending_policy',
            'GET /s/{shelf}/rbac': 'grant load',
            'GET /s/{shelf}/rbac/testAccess': 'shelf load rbac_test_access',
            'GET /s/{shelf}/k/{book}': 'book load',
            'GET /s/{shelf}/k/{book}/rbac': 'grant load',
            'GET /s/{shelf}/k/{book}/rbac/testAccess': 'book load rbac_test_access',
            'POST /node-k8s/{service_id}/inject_root_cert': 'node_k8s create inject_root_cert',
            'GET /things/{id}': 'thing load',
            'POST /things/{id}/actions/archive': 'thing create archive',
            'GET /things/{id}/labels': 'label list',
            'POST /things/{id}/labels': 'label create',
            'POST /things/{id}/labels/archive': 'label create archive',
        },
    },
    {
        def: 'short-literal-def.json',
        expect: {
            'GET /fr/{sheetName}{fileExtension}': 'sheet load',
            'GET /search/{versionNumber}/q/{term}.{ext}': 'term load',
            'GET /x/db': 'database load',
            'GET /misc/qq': 'qq load',
            'GET /misc/qq/{id}': 'qq load',
        },
    },
    {
        def: 'response-media-def.json',
        expect: {
            'GET /terms/{term}/meanings': 'meaning list',
            'GET /terms/{term}/usage': 'term load usage',
            'GET /rooms/{room_id}/attendance': 'attendance list',
            'GET /ids/contentIds/{contentId}': 'artifact load',
        },
    },
    {
        def: 'namespace-prefix-def.json',
        expect: {
            'POST /encode': 'encode create',
            'POST /check': 'check create',
            'POST /hold': 'payment create',
            'GET /safes/{id}': 'safe load',
            'GET /vaults/{id}': 'store load vault',
            'GET /lockers/{id}': 'store load locker',
        },
    },
    {
        def: 'word-break-def.json',
        expect: {
            'GET /farms/{farmId}/croptypes': 'crop_type list',
            'GET /farms/{farmId}/croptypes/{code}': 'crop_type load',
            'GET /boxsizes': 'box_size list',
            'GET /zipcodes': 'zipcode load',
        },
    },
    {
        def: 'operation-id-def.json',
        expect: {
            'POST /signin/{account}/{login}/authenticate': 'session_key create',
            'POST /signin-jwt/{service_id}/{account}/authenticate': 'session_key create',
            'POST /ra/{account}/{service_id}/sign': 'sign create',
        },
    },
    {
        def: 'no-noun-def.json',
        expect: {
            'GET /{vendor}.json': 'plugin load',
            'GET /list.json': 'plugin load',
            'GET /history': 'placed_order list',
            'GET /aq': 'aq_index_result load',
            'POST /deactivate': 'deactivate create',
        },
    },
    {
        def: 'sub-path-def.json',
        expect: {
            'GET /teams/{teamId}/sync/config': 'preference load',
            'POST /teams/{teamId}/sync/config': 'preference create',
            'GET /clubs/{name}/settings': 'club_setting load',
            'PUT /clubs/{name}/settings': 'club_setting update',
            'PUT /parcels/{id}/address': 'parcel update address',
        },
    },
    {
        def: 'record-key-def.json',
        expect: {
            'GET /homes': 'offer list',
            'GET /homes/{homeRef}': 'offer load',
            'GET /regions/spots': 'place list',
            'GET /regions/spots/{spotsId}': 'place load',
            'GET /regions/spots/by-circle': 'place list by_circle',
        },
    },
    {
        def: 'async-result-def.json',
        expect: {
            'POST /report/render': 'render_operation_result create report',
            'GET /report/renderResults/{resultId}': 'render_operation_result load',
            'POST /devices/{deviceId}/render': 'render_operation_result create device',
        },
    },
    {
        def: 'relationship-def.json',
        expect: {
            'GET /expenses/{expenseId}': 'expense load',
            'POST /expenses/{expenseId}/relationships/tags': 'expense create tags',
            'DELETE /expenses/{expenseId}/relationships/tags': 'expense remove tags',
            'PATCH /expenses/{expenseId}/relationships/category': 'expense patch category',
        },
    },
    {
        def: 'key-noun-def.json',
        expect: {
            'GET /tsp/answer/{jobId}': 'job load tsp_answer',
            'GET /grid/answer/{jobId}': 'job load grid_answer',
            'GET /wiki/{sheetName}': 'wiki load',
            'PATCH /portal/{storeKey}': 'portal patch',
        },
    },
    {
        def: 'ruling-gaps-def.json',
        expect: {
            'GET /catalog/{vendor}/{plugin}.json': 'plugin load',
            'POST /LedgerLinks/ArchiveEntries': 'ledger_link create archive_entries',
            'GET /alerts/topics': 'topic list',
            'GET /search/notes': 'search list note',
            'GET /journal/{journal_id}/digest': 'digest load',
            'GET /journal/{journal_id}/following': 'journal load following',
        },
    },
    {
        def: 'command-action-def.json',
        expect: {
            'GET /api/doc': 'doc load',
            'POST /api/doc/mdconvert': 'doc create mdconvert',
            'POST /api/doc/docmerge': 'doc create docmerge',
            'GET /projects/{id}/packages': 'package list',
            'PUT /projects/{id}/packages/nuget': 'package update nuget',
            'PUT /projects/{id}/packages/nuget/symbolpackage': 'package update symbolpackage',
            'GET /widgets/{id}': 'widget load',
            'POST /widgets/{id}/labels': 'widget create labels',
        },
    },
    {
        def: 'keyed-verb-def.json',
        expect: {
            'GET /v3/notes/{bookId}': 'note list',
            'GET /v3/notes/{bookId}/{id}': 'note load',
            'POST /v3/notes/{bookId}/{id}/_pin': 'note create pin',
            'POST /v3/notes/{bookId}/{id}/_mute': 'note create mute',
        },
    },
    // Readings both strategies share: a POST that reads beneath an item, a record
    // that holds lists, names that carry no entity, route syntax, a method with
    // no component of its own, verb words, and a verb after a run of keys.
    {
        def: 'read-verb-item-def.json',
        expect: {
            'GET /gadgets': 'gadget list',
            'GET /gadgets/{gadgetId}': 'gadget load',
            'POST /gadgets/{gadgetId}/getLinkedTags': 'gadget list get_linked_tags',
        },
    },
    {
        def: 'record-array-def.json',
        expect: {
            'GET /boards': 'board list',
            'GET /boards/{boardId}': 'board load',
            'GET /boards/{boardId}/acl': 'board load acl',
            'GET /me': 'account load',
            'GET /reports/latest': 'report load latest',
        },
    },
    {
        def: 'generic-name-def.json',
        expect: {
            'GET /boards/{boardId}': 'board load',
            'POST /boards/{boardId}/rules/check': 'board create rule_check',
            'POST /notices/{noticeId}/pin{format}': 'notice create pin',
            'POST /notices/{noticeId}/retract{format}': 'notice create retract',
            'GET /notices/{noticeId}{format}': 'notice load',
            'GET /units/{unitId}/teamgroups': 'team_group list',
            'POST /units/{unitId}/teamgroups': 'team_group create',
            'POST /v1/gadgets/validate': 'gadget create validate',
            'GET /v1/gadgets/{gadget}': 'gadget load',
            'PATCH /v1/gadgets/{gadget}/owners': 'gadget patch owners',
            'GET /v2/kinds': 'kind list',
            'GET /v2/readings': 'reading list',
            'GET /v2/readings/{readingId}': 'reading load',
            'GET /v2/sensors': 'sensor list',
            'GET /v2/zones': 'zone list',
        },
    },
    {
        def: 'route-syntax-def.json',
        expect: {
            'GET /echo': 'echo load',
            'TRACE /echo': 'echo TRACE',
            'GET /labels/{labelId}': 'label load',
            'DELETE /labels/{labelId}#keys': 'label remove',
            'GET /lines/{lineId}': 'line load',
            'GET /lines/{lineId}/stop/{stopId}': 'stop load',
            'DELETE /owners/{ownerId}/pets/${petId}': 'pet remove',
            'GET /owners/{ownerId}/pets/${petId}': 'pet load',
            'POST /walkers/{walkerId}/send_to_front{format}': 'walker create send_to_front',
            'POST /walkers/{walkerId}/walks/reset{format}': 'walker create walk_reset',
            'GET /walkers/{walkerId}/walks{format}': 'walker load walk',
            'GET /walkers/{walkerId}{format}': 'walker load',
        },
    },
    {
        def: 'same-path-record-def.json',
        expect: {
            'GET /colors': 'color list',
            'GET /colors/{colorId}': 'color load',
            'DELETE /gardens/{gardenId}/plot/{plotId}': 'garden_plot remove',
            'GET /gardens/{gardenId}/plot/{plotId}': 'garden_plot load',
            'PUT /gardens/{gardenId}/plot/{plotId}': 'garden_plot update',
            'GET /shapes': 'shape list',
            'GET /shapes/{shapeId}': 'shape load',
            'GET /sizes': 'size list',
            'GET /sizes/{sizeId}': 'size load',
            'GET /staff/holidays': 'holiday load',
            'DELETE /staff/holidays/{id}': 'holiday remove',
            'GET /staff/holidays/{id}': 'holiday load',
        },
    },
    {
        def: 'verb-word-def.json',
        expect: {
            'GET /books': 'book list',
            'GET /books/autocomplete': 'book list autocomplete',
            'GET /books/contains': 'book list contains',
            'GET /messages/{messageId}': 'message load',
            'PUT /messages/{messageId}/bypass': 'message update bypass',
            'GET /queues/{queueId}': 'queue load',
            'POST /queues/{queueId}/reorder': 'queue create reorder',
            'POST /queues/{queueId}/shuffle': 'queue create shuffle',
            'GET /uploads/{uploadId}': 'upload load',
            'POST /uploads/{uploadId}/finish': 'upload create finish',
            'GET /api/export': 'export list',
            'POST /api/export': 'export create',
            'GET /api/export/{exportId}': 'export load',
            'POST /api/export/{exportId}/upload': 'export create upload',
            'POST /books/upload': 'book create upload',
        },
    },
    {
        def: 'keyed-verb-3-def.json',
        expect: {
            'GET /shops/{owner}/{shop}': 'shop list',
            'GET /shops/{owner}/{shop}/{orderNum}': 'order_detail load',
            'POST /shops/{owner}/{shop}/{orderNum}/cancel': 'order_detail create cancel',
            'POST /shops/{owner}/{shop}/{orderNum}/retry': 'order_detail create retry',
        },
    },
    {
        def: 'tag-key-def.json',
        expect: {
            'GET /teams/{teamId}': 'team load',
            'DELETE /teams/{teamId}/players/{playerId}': 'player remove',
            'POST /teams/{teamId}/players/{playerId}/activate': 'player create activate',
            'GET /vaults/{vaultId}/o/{entry}': 'object load',
        },
    },
    {
        def: 'method-name-def.json',
        expect: {
            'GET /rpc?method=acme.widgets.getInfo': 'widget load get_info',
            'GET /rpc?method=acme.widgets.search': 'widget list search',
            'GET /rpc?method=acme.gadgets.parts.getList': 'part list get_list',
        },
    },
    {
        def: 'singleton-part-def.json',
        expect: {
            'GET /store/settings': 'setting load',
            'GET /store/settings/sort-rules': 'setting load sort_rules',
            'PUT /store/settings/sort-rules': 'setting update sort_rules',
            'DELETE /store/settings/sort-rules': 'setting remove sort_rules',
            'PATCH /store/settings/theme': 'setting patch theme',
        },
    },
    {
        def: 'item-read-def.json',
        expect: {
            'GET /messages/{messageId}': 'message load',
            'GET /messages/{messageId}/details': 'message load details',
            'GET /employees/{employeeId}/photo/{width}': 'employee load photo',
            'GET /reports/{reportId}/contents': 'report load content',
        },
    },
    {
        def: 'shared-selector-def.json',
        expect: {
            'GET /widgets': 'widget list',
            'GET /catalog/widgets': 'widget list catalog_widgets',
            'GET /widgets/catalog': 'widget list catalog',
            'GET /widgets?view=full': 'widget list',
            'GET /featured/widgets': 'widget list',
        },
    },
    {
        def: 'version-verb-def.json',
        expect: {
            'GET /api/v3/search': 'search load',
            'POST /api/v3/stories/search': 'story list search',
            'GET /api/v3/stories/{story_id}': 'story load',
            'GET /api/v3/packages/conan/v1/ping': 'conan load',
        },
    },
    {
        def: 'empty-object-def.json',
        expect: {
            'GET /repos/{owner}/{repo}/actions/secrets/{secret_name}': 'secret load',
            'PUT /repos/{owner}/{repo}/actions/secrets/{secret_name}': 'secret update',
            'DELETE /repos/{owner}/{repo}/actions/secrets/{secret_name}': 'secret remove',
            'GET /repos/{owner}/{repo}/actions/runs/{run_id}': 'run load',
            'POST /repos/{owner}/{repo}/actions/runs/{run_id}/rerun': 'run create rerun',
        },
    },
    {
        def: 'open-object-def.json',
        expect: {
            'GET /holidays': 'leave_record list',
            'POST /holidays': 'leave_record create',
            'GET /holidays/{id}': 'leave_record load',
            'DELETE /holidays/{id}': 'leave_record remove',
        },
    },
    {
        def: 'path-extension-def.json',
        expect: {
            'GET /widgets': 'widget list',
            'GET /widgets/{widgetId}/parts': 'part load',
            'GET /gadgets/{gadgetId}/parts': 'part load',
        },
    },
    {
        def: 'post-list-collision-def.json',
        expect: {
            'GET /widgets/list': 'widget list list',
            'POST /widgets/list': 'widget post list',
        },
    },
    {
        def: 'second-method-def.json',
        expect: {
            'GET /archive/orders': 'order list',
            'GET /orders': 'order list',
            'GET /recipients/search': 'recipient list search',
            'GET /recipients/{recipient_id}': 'recipient load',
            'POST /archive/orders': 'order create',
            'POST /recipients/search': 'recipient post search',
        },
    },
    {
        def: 'cycle-union-def.json',
        expect: {
            'GET /accounts/{id}': 'account load',
            'GET /people/{id}': 'person load',
        },
    },
    {
        def: 'reference-answer-def.json',
        expect: {
            'GET /customers': 'customer list',
            'GET /customers/{customer}': 'customer load',
            'GET /customers/{customer}/balance': 'customer load balance',
            'GET /customers/{customer}/tax_ids/{id}': 'customer load tax_ids',
            'GET /devices/{id}': 'device load',
            'GET /devices/{device_id}/history/{id}': 'device_history_item load',
            'GET /users/{id}': 'user load',
            'GET /users/{user_id}/history/{id}': 'user_history_item load',
            'PATCH /devices/{device_id}/history/{id}': 'device_history_item patch',
            'PATCH /users/{user_id}/history/{id}': 'user_history_item patch',
        },
    },
    {
        def: 'item-download-def.json',
        expect: {
            'GET /shelves/{shelfId}': 'shelf load',
            'GET /shelves/{shelfId}/books': 'book list',
            'GET /shelves/{shelfId}/books/{bookId}': 'book load',
            'GET /shelves/{shelfId}/cover': 'shelf load cover',
            'GET /shelves/{shelfId}/cover/{width}': 'shelf load cover',
            'PUT /shelves/{shelfId}/books/{bookId}': 'book update',
        },
    },
    {
        def: 'verb-noun-def.json',
        expect: {
            'GET /account': 'account load',
            'GET /c/{id}/show': 'category load',
            'GET /shows': 'show list',
            'GET /shows/{id}': 'show load',
            'GET /tokens': 'token list',
            'POST /account/2/verify': 'account create verify',
            'POST /tokens/authorize': 'token create authorize',
            'GET /users/{userId}': 'user load',
            'PUT /users/{userId}/avatar/pick': 'user update avatar_pick',
        },
    },
    {
        def: 'dotted-part-def.json',
        expect: {
            'GET /agents.{mode}.json': 'agent list',
            'GET /files/NOTICE.html.gz': 'notice load',
            'GET /store/keystore.p12': 'keystore load',
            'POST /config/org.example.alpha.Widget': 'org create org_example_alpha_widget',
            'POST /config/org.example.beta.Gadget': 'org create',
        },
    },
    {
        def: 'procedure-def.json',
        expect: {
            'GET /#Action=GetWidgets': 'widget load get',
            'GET /records.get_entries': 'entry load get',
            'GET /records.metadata': 'record load',
            'POST /#Action=BatchDeleteWidgets': 'widget create batch_delete',
            'POST /#Action=ListGadgets': 'gadget create list',
            'POST /#Action=Select': 'action_select create',
        },
    },
    {
        def: 'blank-tag-def.json',
        expect: {
            'GET /alerts': 'alert load',
            'GET /settings': 'setting load',
            'GET /suggestions': 'suggestion load',
        },
    },
    {
        def: 'dotted-method-def.json',
        expect: {
            'GET /parcels.info': 'parcel load',
            'GET /parcels.list': 'parcel list',
            'GET /parcels.lookupByCode': 'parcel load parcels_lookup_by_code',
            'GET /parcels.remote.info': 'parcel load parcels_remote_info',
            'GET /plugins.scopes.list': 'plugin list plugins_scopes_list',
            'GET /plugins.uninstall': 'plugin load plugins_uninstall',
            'GET /posters.landscape': 'poster load posters_landscape',
            'GET /posters.portrait': 'poster load',
            'GET /rooms.history': 'room list rooms_history',
            'POST /badges.revoke': 'badge create badges_revoke',
            'POST /parcels.delete': 'parcel create parcels_delete',
            'POST /parcels.upload': 'parcel create parcels_upload',
            'POST /rooms.archive': 'room create rooms_archive',
            'POST /rooms.create': 'room create',
            'POST /rooms.join': 'room create rooms_join',
        },
    },
    {
        def: 'generated-name-def.json',
        expect: {
            'GET /night_mode': 'night_mode load',
            'GET /saved_networks': 'saved_network list',
            'GET /v1/source/{name}': 'source load',
            'POST /v1/prefix': 'prefix create',
        },
    },
    {
        def: 'id-list-def.json',
        expect: {
            'DELETE /groups/playlists/{id}/ids/{itemId}': 'playlist remove ids',
            'GET /groups/playlists': 'playlist list',
            'GET /groups/playlists/{id}': 'playlist load',
            'GET /groups/playlists/{id}/ids': 'playlist load ids',
            'POST /groups/playlists/{id}/ids': 'playlist create ids',
        },
    },
    {
        def: 'verb-tag-def.json',
        expect: {
            'GET /archive/photos/{photoId}': 'photo load',
            'GET /sso/okta/start': 'okta load start',
            'POST /archive/notes/search': 'note list search',
            'POST /archive/photos/search': 'photo list search',
            'POST /library/books/search': 'book list search',
        },
    },
    {
        def: 'trailing-verb-def.json',
        expect: {
            'GET /snoozes': 'snooze list',
            'POST /alerts/snooze': 'alert create snooze',
            'POST /caches/clear': 'cache create clear',
            'POST /drones/enroll': 'drone create enroll',
            'POST /journals/compact': 'journal create compact',
            'POST /nodes/{nodeId}/certificate/rotate': 'node create certificate_rotate',
            'POST /pools/warm': 'pool create warm',
            'POST /secrets/rotate': 'secret create rotate',
            'POST /tickets/resolve': 'ticket create resolve',
            'POST /tickets/unresolve': 'ticket create unresolve',
            'POST /uploads/finalize': 'upload create finalize',
        },
    },
    {
        def: 'se-plural-def.json',
        expect: {
            'GET /addresses': 'address list',
            'GET /clauses/{clauseId}': 'clause load',
            'GET /leases': 'lease list',
            'GET /leases/{leaseId}': 'lease load',
            'GET /purposes': 'purpose list',
            'GET /statuses': 'status list',
            'GET /tool_uses': 'tool_use list',
        },
    },
    {
        def: 'schema-pointer-def.json',
        expect: {
            'GET /gardens/{gardenId}': 'garden load',
            'GET /gardens/{gardenId}/pages/bed_totals': 'bed_total load',
        },
    },
    {
        def: 'two-letter-def.json',
        expect: {
            'GET /db': 'db load',
            'GET /me': 'me load',
            'GET /x': 'xnt load',
        },
    },
    {
        def: 'codename-def.json',
        expect: {
            'GET /robots/{id}/nova/lifecycle': 'robot_lifecycle load',
            'GET /robots/{id}/zeta/lifecycle': 'robot_lifecycle load zeta',
            'POST /robots/{id}/nova/dock': 'managed_robot_docking create',
            'POST /robots/{id}/nova/lifecycle': 'robot_lifecycle create',
            'POST /robots/{id}/nova/tasks/{taskId}/replies': 'robot_task create',
            'POST /robots/{id}/zeta/lifecycle': 'robot_lifecycle create zeta',
            'POST /robots/{id}/zeta/tasks/{taskId}/replies': 'robot_task create zeta',
        },
    },
    {
        def: 'deprecated-twin-def.json',
        expect: {
            'GET /studio/widgets': 'widget list',
            'GET /old/widgets': 'widget list old',
            'GET /studio/widgets/{widgetId}': 'widget load',
            'POST /studio/widgets/{widgetId}/archive': 'widget create archive',
            'POST /old/widgets/{widgetId}/archive': 'widget create old_archive',
            'POST /studio/widgets/{widgetId}/pause': 'widget create pause',
            'POST /old/widgets/{widgetId}/pause': 'widget create pause',
            'POST /studio/widgets/{widgetId}/resume': 'widget create resume',
            'POST /old/widgets/{widgetId}/resume': 'widget create resume',
        },
    },
    {
        def: 'namespace-collection-def.json',
        expect: {
            'GET /networking/spaces': 'networking_space load',
            'POST /networking/spaces': 'networking_space create',
            'GET /networking/spaces/{spaceId}': 'networking_space load',
            'POST /networking/spaces/{spaceId}/archive': 'networking_space create archive',
            'GET /observability/spaces': 'observability_space load',
            'DELETE /observability/spaces/{spaceId}': 'observability_space remove',
            'POST /observability/spaces/{spaceId}/archive': 'observability_space create archive',
            'GET /store/books': 'book list',
            'GET /catalog/books': 'book list catalog',
            'GET /environments': 'environment list',
            'GET /environments/{environmentId}': 'environment load',
            'GET /verify/environments': 'verify_environment load',
            'POST /verify/environments': 'verify_environment create',
            'PATCH /verify/environments/{environmentId}': 'verify_environment patch',
            'GET /v1/gadgets': 'gadget load v1',
            'GET /v2/gadgets': 'gadget load',
            'GET /files/{fileId}': 'file load',
            'GET /folders/{folderId}/files/{fileId}': 'file load',
            'GET /north/zones': 'north_zone list',
            'GET /south/zones/{zoneId}': 'south_zone load',
            'GET /apps/{appId}/deployments': 'app_deployment list',
            'GET /sites/{siteId}/deployments/{deploymentId}': 'site_deployment load',
            'GET /pages/{pageId}/components': 'component list',
            'GET /pages/{pageId}/components/{componentId}': 'component load',
            'GET /groups/{groupId}/components': 'group_component list',
            'GET /teams/{teamId}/members': 'team_member list',
            'GET /orgs/{orgId}/members': 'member load',
            'GET /orgs/{orgId}/members/{memberId}': 'member load',
            'GET /2/messages': 'message list',
            'GET /2/messages/{messageId}': 'message load',
            'GET /2/rooms/{roomId}/messages': 'room_message list',
            'GET /3ds/sessions/{sessionId}': 'n3ds_session load',
            'GET /web/sessions/{sessionId}': 'web_session load',
        },
    },
    {
        def: 'path-methods-def.json',
        expect: {
            'GET /gauges': 'gauge list',
            'PATCH /gauges/{gaugeId}': 'gauge patch',
            'PUT /locks/{lockId}': 'lock update',
            'PATCH /locks/{lockId}': 'lock patch',
            'PUT /doors/{doorId}': 'door update',
            'PATCH /doors/{doorId}': 'door patch',
            'POST /meters/{meterId}/readings': 'reading create',
            'GET /meters/{meterId}/readings/{readingId}': 'reading load',
            'GET /yards/{yardId}/crates': 'parcel list',
            'GET /yards/{yardId}/crates/{crateId}': 'parcel load',
        },
    },
    {
        def: 'created-answer-def.json',
        expect: {
            'POST /badges': 'badge create',
            'POST /transcripts': 'transcript create',
        },
    },
    {
        def: 'record-envelope-def.json',
        expect: {
            'GET /monitors/{monitorId}': 'monitor load',
            'POST /observe/samples/search': 'sample list search',
        },
    },
    {
        def: 'record-copies-def.json',
        expect: {
            'GET /gauges': 'gauge list',
            'GET /gauges/{gaugeId}': 'gauge load',
            'GET /jobs/{jobId}': 'job load',
            'PATCH /gauges/{gaugeId}': 'gauge patch',
            'POST /gauges': 'gauge create',
            'POST /jobs': 'job create',
        },
    },
    // Beneath a record's key, a command is decided by its answer: nothing or
    // that record makes it the record's action, a record with an id of its own
    // a child entity, and a non-record beneath the child the child's action.
    {
        def: 'command-answer-def.json',
        expect: {
            'GET /tasks/{task_id}': 'task load',
            'POST /tasks/{task_id}/handled': 'task create handled',
            'POST /agents/{agent_id}/desk/marked_read': 'agent create desk_marked_read',
            'POST /agents/{agent_id}/desk/opened': 'agent create desk_opened',
            'POST /agents/{agent_id}/lab/marked_read': 'agent create lab_marked_read',
            'GET /reports/{report_id}': 'report load',
            'POST /reports/{report_id}/summary': 'report create summary',
            'GET /calls/{call_id}': 'call load',
            'POST /calls/{call_id}/recordings': 'recording create',
            'POST /calls/{call_id}/recordings/urls': 'recording create urls',
            'POST /calls/{call_id}/transcript': 'call create transcript',
        },
    },
    // A list reads the array its body names for its entity, and a GET that a
    // list would read whole answers one record, so it is a load.
    {
        def: 'list-answer-def.json',
        expect: {
            'GET /agent_apps': 'agent_app list',
            'GET /agent_skills': 'agent_skill list',
            'GET /dreams': 'dream list',
            'GET /readings': 'reading load',
            'POST /reports/search': 'report load search',
            'GET /settings': 'setting load',
            'GET /workspace_activity': 'workspace_activity load',
        },
    },
    {
        def: 'load-points-def.json',
        expect: {
            'GET /dials/{dialId}': 'dial load',
            'GET /panels/{panelId}/dials/{dialId}': 'dial load',
            'POST /dials': 'dial create',
            'POST /panels/{panelId}/dials': 'dial create',
        },
    },
    {
        def: 'load-drops-def.json',
        expect: {
            'GET /alerts': 'alert list',
            'GET /alerts/{alert_id}': 'alert load',
            'GET /monitors/{monitor_id}': 'monitor load',
        },
    },
];
(0, node_test_1.describe)('rulings', () => {
    (0, node_test_1.after)(() => {
        for (const dir of staged) {
            Fs.rmSync(dir, { recursive: true, force: true });
        }
    });
    // A record named less the definition's namespace keeps its declared fields.
    (0, node_test_1.test)('namespace-prefix-def.json fields', async () => {
        const bres = await build('namespace-prefix-def.json', 'heuristic01', true);
        const store = bres.apimodel.main.kit.entity.store;
        node_assert_1.default.deepStrictEqual(Object.keys(store.fields).sort(), ['id', 'name', 'rank']);
    });
    // A method stored under its own name, its operation taken, keeps its own
    // transform and leaves the first method's alone.
    (0, node_test_1.test)('post-list-collision-def.json transforms', async () => {
        const ops = (await guide('post-list-collision-def.json', 'heuristic01'))
            .entity.widget.path['/widgets/list'].op;
        node_assert_1.default.strictEqual(ops.list.transform.res, '`body.items`');
        node_assert_1.default.strictEqual(ops.post.transform.res, '`body.data`');
    });
    // The path named first decides where the parser cuts the cycle, not what a field holds.
    (0, node_test_1.test)('cycle-union-def.json unions', async () => {
        const bres = await build('cycle-union-def.json', 'heuristic01', true);
        const { account, person } = bres.apimodel.main.kit.entity;
        node_assert_1.default.deepStrictEqual(account.fields.limit.union, { count: 1, branches: 3, depth: 0 });
        node_assert_1.default.deepStrictEqual(account.fields.owner.union, { count: 2, branches: 3, depth: 6 });
        node_assert_1.default.deepStrictEqual(person.fields.account.union, { count: 2, branches: 3, depth: 4 });
    });
    // A path's second method for an operation is a point of it, corrected by its
    // own guide entry. It never takes the plain call from another path.
    (0, node_test_1.test)('second-method-def.json points', async () => {
        const entry = 'guide: entity: order: path: "/archive/orders": op: create: active: false\n' +
            'guide: entity: order: path: "/archive/orders": op: post: {\n  method: "POST"\n' +
            '  op: "list"\n  transform: res: "`body.result`"\n  body: media: "text/plain"\n}\n';
        const bres = await build('second-method-def.json', 'heuristic01', true, { entry });
        const entities = bres.apimodel.main.kit.entity;
        const points = (ent) => Object.fromEntries(entities[ent].op.list.points.map((pt) => [pt.m + ' ' + pt.o, [pt.q?.$action ?? '', (pt.q?.exist ?? []).join(), pt.t.res,
                pt.rb?.media ?? (pt.bf ?? []).join()]]));
        node_assert_1.default.deepStrictEqual(points('recipient'), {
            'GET /recipients/search': ['search', '', '`body.result`', ''],
            'POST /recipients/search': ['post_search', '', '`body.result`', 'conditions,list_id'],
        });
        node_assert_1.default.deepStrictEqual(points('order'), {
            'GET /archive/orders': ['', 'q', '`body.result`', ''],
            'GET /orders': ['', '', '`body.result`', ''],
            'POST /archive/orders': ['archive', '', '`body.result`', 'text/plain'],
        });
        node_assert_1.default.strictEqual(entities.order.op.create, undefined);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note), []);
    });
    // A create answering 201 and no 200 is typed from its answer as from a 200.
    (0, node_test_1.test)('created-answer-def.json fields', async () => {
        const entity = (await build('created-answer-def.json', 'heuristic01', true))
            .apimodel.main.kit.entity;
        node_assert_1.default.deepStrictEqual(Object.keys(entity.transcript.fields).sort(), ['createdAt', 'fileName', 'interviewId', 'locale', 'transcriptId']);
        node_assert_1.default.strictEqual(entity.transcript.fields.transcriptId.r, true);
        node_assert_1.default.deepStrictEqual(Object.keys(entity.badge.fields).sort(), ['id', 'label']);
    });
    // Fields come from the record the response transform reads, not the keys
    // beside it, and a list's request body is its filter.
    (0, node_test_1.test)('record-envelope-def.json fields', async () => {
        const entity = (await build('record-envelope-def.json', 'heuristic01', true))
            .apimodel.main.kit.entity;
        node_assert_1.default.deepStrictEqual(Object.keys(entity.monitor.fields).sort(), ['id', 'name', 'threshold']);
        node_assert_1.default.strictEqual(entity.monitor.fields.id.r, true);
        node_assert_1.default.deepStrictEqual(Object.keys(entity.sample.fields).sort(), ['at', 'value']);
    });
    // The fields of a record inside an envelope are its own, as its key is, and
    // a write that leaves out a value beside it is named.
    (0, node_test_1.test)('nested-envelope-def.json fields', async () => {
        const bres = await build('nested-envelope-def.json', 'heuristic01', true);
        const names = (ent) => Object.keys(bres.apimodel.main.kit.entity[ent].fields).sort();
        node_assert_1.default.deepStrictEqual(names('budget'), ['id', 'name']);
        node_assert_1.default.deepStrictEqual(names('payee'), ['id', 'name']);
        node_assert_1.default.deepStrictEqual(names('app'), ['Id', 'Name']);
        node_assert_1.default.deepStrictEqual(names('setting'), ['language', 'theme']);
        node_assert_1.default.deepStrictEqual(names('template'), ['fields', 'id', 'pages']);
        node_assert_1.default.deepStrictEqual(names('account'), ['account_ref', 'title']);
        node_assert_1.default.strictEqual(bres.apimodel.main.kit.entity.account.id.field, 'account_ref');
        const reads = bres.ctx.warn.history.map((w) => w.note).filter((note) => note.includes(' reads '));
        node_assert_1.default.deepStrictEqual(reads, [
            'create POST /budgets/{budget_id}/payees reads `body.data.payee` and drops `server_knowledge`: ' +
                'declare the one it reads in guide.aontu',
        ]);
    });
    // The fields of an answer that only its example describes are the example's,
    // which says nothing of what is required.
    (0, node_test_1.test)('example-shape-def.json fields', async () => {
        const entity = (await build('example-shape-def.json', 'heuristic01', true))
            .apimodel.main.kit.entity;
        const types = (ent) => Object.fromEntries(Object.values(entity[ent].fields)
            .map((field) => [field.n, field.t]));
        node_assert_1.default.deepStrictEqual(types('genre'), { name: '`$STRING`', slug: '`$STRING`' });
        node_assert_1.default.deepStrictEqual(types('group'), { id: '`$INTEGER`', name: '`$STRING`' });
        node_assert_1.default.deepStrictEqual(types('label'), { id: '`$INTEGER`', name: '`$STRING`' });
        node_assert_1.default.deepStrictEqual(types('setting'), { emails: '`$ARRAY`', mode: '`$STRING`', muted: '`$BOOLEAN`' });
        node_assert_1.default.deepStrictEqual(Object.keys(entity.label.op).sort(), ['list', 'load']);
        node_assert_1.default.deepStrictEqual([entity.label.fields.id.r, entity.label.fields.name.r], [true, true]);
    });
    // A field is required only where every copy of the record requires it, and
    // a 202 answer, which describes the request, is no copy.
    (0, node_test_1.test)('record-copies-def.json requiredness', async () => {
        const entity = (await build('record-copies-def.json', 'heuristic01', true))
            .apimodel.main.kit.entity;
        const fields = entity.gauge.fields;
        node_assert_1.default.deepStrictEqual(Object.keys(fields).sort(), ['firingGroups', 'id', 'name', 'unit']);
        node_assert_1.default.deepStrictEqual(Object.keys(fields).filter((n) => fields[n].r).sort(), ['id', 'name']);
        node_assert_1.default.deepStrictEqual(fields.firingGroups.op.list, { req: true, type: '`$INTEGER`' });
        const job = entity.job.fields;
        node_assert_1.default.deepStrictEqual(Object.keys(job).sort(), ['duplicate', 'id', 'jobId', 'kind', 'status']);
        node_assert_1.default.deepStrictEqual(Object.keys(job).filter((n) => job[n].r).sort(), ['id', 'kind', 'status']);
    });
    // An operation requires a field only where all its declarations do, and
    // takes the type of a declaration that says so.
    (0, node_test_1.test)('load-points-def.json requiredness', async () => {
        const dial = (await build('load-points-def.json', 'heuristic01', true))
            .apimodel.main.kit.entity.dial.fields;
        node_assert_1.default.deepStrictEqual(Object.keys(dial).filter((n) => dial[n].r).sort(), ['hue', 'id']);
        node_assert_1.default.deepStrictEqual(Object.keys(dial.label.op ?? {}), []);
        node_assert_1.default.deepStrictEqual(dial.hue.op, { create: { req: false, type: '`$STRING`' } });
    });
    // A field a request sends as another type than the record's keeps that type
    // for the operation. An answer of another type adds nothing.
    (0, node_test_1.test)('load-points-def.json request types', async () => {
        const { mark, unit } = (await build('load-points-def.json', 'heuristic01', true))
            .apimodel.main.kit.entity.dial.fields;
        node_assert_1.default.strictEqual(mark.t, '`$OBJECT`');
        node_assert_1.default.deepStrictEqual(mark.op, { create: { req: false, type: '`$STRING`' } });
        node_assert_1.default.deepStrictEqual(Object.keys(unit.op ?? {}), []);
    });
    // The list warning stays only where neither the array nor the load applies,
    // and still names the lists of records a list drops.
    (0, node_test_1.test)('list-answer-def.json transforms', async () => {
        const bres = await build('list-answer-def.json', 'heuristic01', false);
        const op = (ent, path, name) => bres.guide.entity[ent].path[path].op[name];
        node_assert_1.default.strictEqual(op('dream', '/dreams', 'list').transform.res, '`body.dreams`');
        node_assert_1.default.strictEqual(op('agent_skill', '/agent_skills', 'list').transform.res, '`body.skills`');
        node_assert_1.default.strictEqual(op('agent_app', '/agent_apps', 'list').transform.res, '`body.items`');
        node_assert_1.default.strictEqual(op('setting', '/settings', 'load').transform?.res, undefined);
        node_assert_1.default.strictEqual(op('workspace_activity', '/workspace_activity', 'load').transform?.res, undefined);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note), [
            'list GET /agent_apps reads `body.items` and drops `install_targets`: ' +
                'declare the one it reads in guide.aontu',
            'list GET /agent_skills reads `body.skills` and drops `agents`: ' +
                'declare the one it reads in guide.aontu',
        ]);
    });
    // A load that unwraps one key warns about the lists of records beside it,
    // and a project guide that declares what it reads settles the warning.
    (0, node_test_1.test)('load-drops-def.json warnings', async () => {
        const drops = 'load GET /alerts/{alert_id} reads `body.alert` and drops `activations`';
        const bres = await build('load-drops-def.json', 'heuristic01', false);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note), [drops + ': declare the one it reads in guide.aontu']);
        const lines = [];
        const log = (0, util_1.Pino)({ level: 'info' }, { write: (line) => lines.push(JSON.parse(line)) });
        const settled = await build('load-drops-def.json', 'heuristic01', false, {
            log,
            entry: "guide: entity: alert: path: '/alerts/{alert_id}': op: load: transform: " +
                "res: '`body.alert`'\n",
        });
        node_assert_1.default.deepStrictEqual(settled.ctx.warn.history, []);
        node_assert_1.default.deepStrictEqual(lines.filter((line) => 'warning-resolved' === line.point)
            .map((line) => [line.level, line.note]), [[30, drops + ': resolved in guide.aontu']]);
    });
    // The base guide reached through another file settles nothing of its own,
    // and is left on disk with the reads it infers.
    (0, node_test_1.test)('load-drops-def.json nested base guide', async () => {
        const drops = 'load GET /alerts/{alert_id} reads `body.alert` and drops `activations`';
        const over = {
            head: '@"@voxgig/apidef/model/guide.aontu"\n@"./shared.aontu"\n',
            shared: '@"./base-guide.aontu"\n',
        };
        const bres = await build('load-drops-def.json', 'heuristic01', false, over);
        node_assert_1.default.deepStrictEqual(bres.ctx.warn.history.map((w) => w.note), [drops + ': declare the one it reads in guide.aontu']);
        const base = Fs.readFileSync(Path.join(bres.ctx.opts.folder, 'guide', 'base-guide.aontu'), 'utf8');
        node_assert_1.default.match(base, /op: load: transform: res: \*\("`body\.alert`"\)\|top/);
        const settled = await build('load-drops-def.json', 'heuristic01', false, {
            ...over,
            entry: "guide: entity: alert: path: '/alerts/{alert_id}': op: load: transform: " +
                "res: '`body.alert`'\n",
        });
        node_assert_1.default.deepStrictEqual(settled.ctx.warn.history, []);
    });
    for (const ruling of RULINGS) {
        (0, node_test_1.test)(ruling.def, async () => {
            const got = owners(await guide(ruling.def, 'heuristic01'));
            for (const [route, expect] of Object.entries(ruling.expect)) {
                node_assert_1.default.strictEqual(got[route], expect, route);
            }
        });
    }
});
//# sourceMappingURL=rulings.test.js.map