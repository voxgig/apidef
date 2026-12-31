/* Copyright (c) 2026 Voxgig Ltd, MIT License */

package apidef

import (
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// Mirrors ts/test/rulings.test.ts: each fixture shows one of the maintainer's
// classification rulings, and the port must classify it as the TypeScript
// guide does.

// The entity and operation of each route, keyed `METHOD path`.
func rulingOwners(guide map[string]any) map[string]string {
	out := map[string]string{}
	entities, _ := guide["entity"].(map[string]any)
	for _, ename := range sortedKeys(entities) {
		ent, _ := entities[ename].(map[string]any)
		paths, _ := ent["path"].(map[string]any)
		for _, p := range sortedKeys(paths) {
			gp, _ := paths[p].(map[string]any)
			ops, _ := gp["op"].(map[string]any)
			actions := activeActions(gp["action"])
			names := sortedKeys(actions)
			for _, opname := range sortedKeys(ops) {
				op, _ := ops[opname].(map[string]any)
				owner := ename + " " + opname
				if 0 < len(names) {
					owner += " " + strings.Join(names, ",")
				}
				out[safeStr(op["method"])+" "+p] = owner
			}
		}
	}
	return out
}

func TestRulings(t *testing.T) {
	rulings := []struct {
		def    string
		expect map[string]string
	}{
		{
			def: "tag-noun-def.json",
			expect: map[string]string{
				"GET /drawers/":                             "drawer list",
				"POST /drawers/":                            "drawer create",
				"GET /drawers/{drawer_id}":                  "drawer load",
				"DELETE /drawers/{drawer_id}":               "drawer remove",
				"GET /catalog-data/regions/spots/{spotsId}": "spot load",
				"GET /{id}":                                 "thing load",
			},
		},
		{
			def: "wrapper-cmp-def.json",
			expect: map[string]string{
				"GET /widgets":           "widget list",
				"POST /widgets":          "widget create",
				"GET /widgets/{id}":      "widget load",
				"DELETE /widgets/{id}":   "widget remove",
				"GET /widgets/{id}/file": "widget load file",
			},
		},
		{
			def: "key-param-def.json",
			expect: map[string]string{
				"GET /s":                  "shelf list",
				"POST /s":                 "shelf create",
				"GET /s/{shelf}":          "shelf load",
				"PATCH /s/{shelf}":        "shelf patch",
				"DELETE /s/{shelf}":       "shelf remove",
				"GET /s/{shelf}/k":        "book list",
				"GET /s/{shelf}/k/{book}": "book load",
			},
		},
		{
			def: "placeholder-ext-def.json",
			expect: map[string]string{
				"GET /pets.{format}":       "pet list",
				"GET /pets/names.{format}": "name list",
				"GET /toys.{format}":       "toy list",
			},
		},
		{
			def: "sub-read-def.json",
			expect: map[string]string{
				"GET /stores":              "store list",
				"GET /stores/{id}":         "store load",
				"GET /stores/{id}/status":  "store load status",
				"GET /stores/{id}/profile": "profile load",
			},
		},
		{
			def: "projection-def.json",
			expect: map[string]string{
				"GET /owners":                 "owner list",
				"GET /owners/{id}":            "owner load",
				"GET /owners/{id}/nick_names": "owner load nick_name",
				"GET /owners/{id}/pets":       "pet list",
			},
		},
		{
			def: "command-def.json",
			expect: map[string]string{
				"POST /#Action=StartSession":         "session create start",
				"GET /keys":                          "key list",
				"POST /keys/{keyName}/requestTicket": "ticket create",
				"GET /account":                       "account load",
				"POST /account":                      "account create",
				"POST /devices/v2/add-device":        "add_device create",
			},
		},
		{
			def: "post-read-def.json",
			expect: map[string]string{
				"POST /listSavedCards": "saved_card list",
				"GET /things":          "thing list",
				"POST /things/search":  "thing list search",
				"POST /things/count":   "thing create count",
			},
		},
		{
			def: "module-affix-def.json",
			expect: map[string]string{
				"GET /v1/GadgetsApi":                "gadget list",
				"POST /v1/GadgetsApi":               "gadget create",
				"GET /v1/GadgetsApi/{serial}":       "gadget load",
				"DELETE /v1/GadgetsApi/{serial}":    "gadget remove",
				"POST /v1/GadgetsApi/Find":          "gadget list find",
				"GET /v1/BadgesApi/Active/{serial}": "badge load",
			},
		},
		{
			def: "prefix-tag-def.json",
			expect: map[string]string{
				"GET /alerts/deviceSubscriptions":                "device_subscription list",
				"POST /alerts/deviceSubscriptions":               "device_subscription create",
				"GET /alerts/deviceSubscriptions/{device_id}":    "device_subscription load",
				"DELETE /alerts/deviceSubscriptions/{device_id}": "device_subscription remove",
				"GET /tiles":                   "tile list",
				"GET /tiles/{tile_id}":         "tile load",
				"GET /tiles/random":            "tile load random",
				"GET /member/{member_id}/fans": "member load fan",
			},
		},
		{
			def: "body-media-def.json",
			expect: map[string]string{
				"POST /#Action=StartSession":                       "session create start",
				"GET /#Action=StartSession":                        "session load start",
				"GET /keys":                                        "key list",
				"POST /keys/{keyName}/requestTicket":               "ticket create",
				"POST /signin/{service_id}/{account}/authenticate": "authenticate create",
			},
		},
		{
			def: "path-syntax-def.json",
			expect: map[string]string{
				"GET /api/notes{fileExtension}":   "note list",
				"GET /{sheetName}{fileExtension}": "sheet load",
				"GET /search/localSearch/.{ext}":  "local_search list",
				"GET /widgets":                    "widget list",
				"GET /widgets/{id}":               "widget load",
				"POST /widgets?desc=html":         "widget create",
			},
		},
		{
			def: "record-name-def.json",
			expect: map[string]string{
				"GET /s/{shelf}":                       "shelf load",
				"GET /s/{shelf}/acl":                   "shelf_access_control list",
				"POST /s/{shelf}/acl":                  "shelf_access_control create",
				"GET /s/{shelf}/acl/{entity}":          "shelf_access_control load",
				"PUT /s/{shelf}/acl/{entity}":          "shelf_access_control update",
				"DELETE /s/{shelf}/acl/{entity}":       "shelf_access_control remove",
				"GET /farms/{farmId}/croptypes":        "croptype list",
				"GET /farms/{farmId}/croptypes/{code}": "croptype load",
			},
		},
		{
			def: "deep-view-def.json",
			expect: map[string]string{
				"GET /teams":          "team list",
				"GET /teams/{teamId}": "team load",
				"GET /meta/teams/{teamId}/sync/billing/status": "team load sync_billing_status",
				"GET /node-eu/{account}/status":                "node_eu load status",
				"GET /hosts/{host_id}/statistics":              "host_statistic list",
			},
		},
		{
			def: "embedded-def.json",
			expect: map[string]string{
				"GET /owners/{id}":               "owner load",
				"GET /owners/{id}/pets":          "owner_pet list",
				"GET /term.json/{term}":          "term load",
				"GET /term.json/{term}/meanings": "term list meaning",
			},
		},
		{
			def: "shared-record-def.json",
			expect: map[string]string{
				"GET /s/{shelf}":                            "shelf load",
				"GET /s/{shelf}/k/{book}":                   "book load",
				"GET /s/{shelf}/defaultBookAcl":             "book_access_control list default_book_acl",
				"POST /s/{shelf}/defaultBookAcl":            "book_access_control create default_book_acl",
				"GET /s/{shelf}/defaultBookAcl/{entity}":    "book_access_control load default_book_acl",
				"DELETE /s/{shelf}/defaultBookAcl/{entity}": "book_access_control remove default_book_acl",
				"GET /s/{shelf}/k/{book}/acl":               "book_access_control list acl",
				"POST /s/{shelf}/k/{book}/acl":              "book_access_control create acl",
				"GET /s/{shelf}/k/{book}/acl/{entity}":      "book_access_control load acl",
				"PUT /s/{shelf}/k/{book}/acl/{entity}":      "book_access_control update acl",
			},
		},
		{
			def: "verb-result-def.json",
			expect: map[string]string{
				"GET /farms/{farmId}/croptypes":        "croptype list",
				"GET /farms/{farmId}/croptypes/{code}": "croptype load",
				"GET /farms/{farmId}/croptypes/$count": "croptype load count",
				"GET /farms/{farmId}/barns":            "barn list",
				"GET /farms/{farmId}/barns/$count":     "barn load count",
				"GET /tasks/{id}":                      "task load",
				"POST /tasks/{id}/cancel":              "task create cancel",
			},
		},
		{
			def: "verb-phrase-def.json",
			expect: map[string]string{
				"GET /s/{shelf}":                               "shelf load",
				"POST /s/{shelf}/lockLendingPolicy":            "shelf create lock_lending_policy",
				"GET /s/{shelf}/rbac":                          "grant load",
				"GET /s/{shelf}/rbac/testAccess":               "shelf load rbac_test_access",
				"GET /s/{shelf}/k/{book}":                      "book load",
				"GET /s/{shelf}/k/{book}/rbac":                 "grant load",
				"GET /s/{shelf}/k/{book}/rbac/testAccess":      "book load rbac_test_access",
				"POST /node-k8s/{service_id}/inject_root_cert": "node_k8s create inject_root_cert",
				"GET /things/{id}":                             "thing load",
				"POST /things/{id}/actions/archive":            "thing create archive",
				"GET /things/{id}/labels":                      "label list",
				"POST /things/{id}/labels":                     "label create",
				"POST /things/{id}/labels/archive":             "label create archive",
			},
		},
		{
			def: "short-literal-def.json",
			expect: map[string]string{
				"GET /fr/{sheetName}{fileExtension}":         "sheet load",
				"GET /search/{versionNumber}/q/{term}.{ext}": "term load",
				"GET /x/db":         "database load",
				"GET /misc/qq":      "qq load",
				"GET /misc/qq/{id}": "qq load",
			},
		},
		{
			def: "response-media-def.json",
			expect: map[string]string{
				"GET /terms/{term}/meanings":      "meaning list",
				"GET /terms/{term}/usage":         "term load usage",
				"GET /rooms/{room_id}/attendance": "attendance list",
				"GET /ids/contentIds/{contentId}": "artifact load",
			},
		},
		{
			def: "namespace-prefix-def.json",
			expect: map[string]string{
				"POST /encode":      "encode create",
				"POST /check":       "check create",
				"POST /hold":        "payment create",
				"GET /safes/{id}":   "safe load",
				"GET /vaults/{id}":  "store load vault",
				"GET /lockers/{id}": "store load locker",
			},
		},
		{
			def: "word-break-def.json",
			expect: map[string]string{
				"GET /farms/{farmId}/croptypes":        "crop_type list",
				"GET /farms/{farmId}/croptypes/{code}": "crop_type load",
				"GET /boxsizes":                        "box_size list",
				"GET /zipcodes":                        "zipcode load",
			},
		},
		{
			def: "operation-id-def.json",
			expect: map[string]string{
				"POST /signin/{account}/{login}/authenticate":          "session_key create",
				"POST /signin-jwt/{service_id}/{account}/authenticate": "session_key create",
				"POST /ra/{account}/{service_id}/sign":                 "sign create",
			},
		},
		{
			def: "no-noun-def.json",
			expect: map[string]string{
				"GET /{vendor}.json": "plugin load",
				"GET /list.json":     "plugin load",
				"GET /history":       "placed_order list",
				"GET /aq":            "aq_index_result load",
				"POST /deactivate":   "deactivate create",
			},
		},
		{
			def: "sub-path-def.json",
			expect: map[string]string{
				"GET /teams/{teamId}/sync/config":  "preference load",
				"POST /teams/{teamId}/sync/config": "preference create",
				"GET /clubs/{name}/settings":       "club_setting load",
				"PUT /clubs/{name}/settings":       "club_setting update",
				"PUT /parcels/{id}/address":        "parcel update address",
			},
		},
		{
			def: "record-key-def.json",
			expect: map[string]string{
				"GET /homes":                   "offer list",
				"GET /homes/{homeRef}":         "offer load",
				"GET /regions/spots":           "place list",
				"GET /regions/spots/{spotsId}": "place load",
				"GET /regions/spots/by-circle": "place list by_circle",
			},
		},
		{
			def: "async-result-def.json",
			expect: map[string]string{
				"POST /report/render":                  "render_operation_result create report",
				"GET /report/renderResults/{resultId}": "render_operation_result load",
				"POST /devices/{deviceId}/render":      "render_operation_result create device",
			},
		},
		{
			def: "relationship-def.json",
			expect: map[string]string{
				"GET /expenses/{expenseId}":                          "expense load",
				"POST /expenses/{expenseId}/relationships/tags":      "expense create tags",
				"DELETE /expenses/{expenseId}/relationships/tags":    "expense remove tags",
				"PATCH /expenses/{expenseId}/relationships/category": "expense patch category",
			},
		},
		{
			def: "key-noun-def.json",
			expect: map[string]string{
				"GET /tsp/answer/{jobId}":  "job load tsp_answer",
				"GET /grid/answer/{jobId}": "job load grid_answer",
				"GET /wiki/{sheetName}":    "wiki load",
				"PATCH /portal/{storeKey}": "portal patch",
			},
		},
		{
			def: "ruling-gaps-def.json",
			expect: map[string]string{
				"GET /catalog/{vendor}/{plugin}.json": "plugin load",
				"POST /LedgerLinks/ArchiveEntries":    "ledger_link create archive_entries",
				"GET /alerts/topics":                  "topic list",
				"GET /search/notes":                   "search list note",
				"GET /journal/{journal_id}/digest":    "digest load",
				"GET /journal/{journal_id}/following": "journal load following",
			},
		},
		{
			def: "command-action-def.json",
			expect: map[string]string{
				"GET /api/doc":                                    "doc load",
				"POST /api/doc/mdconvert":                         "doc create mdconvert",
				"POST /api/doc/docmerge":                          "doc create docmerge",
				"GET /projects/{id}/packages":                     "package list",
				"PUT /projects/{id}/packages/nuget":               "package update nuget",
				"PUT /projects/{id}/packages/nuget/symbolpackage": "package update symbolpackage",
				"GET /widgets/{id}":                               "widget load",
				"POST /widgets/{id}/labels":                       "widget create labels",
			},
		},
		{
			def: "keyed-verb-def.json",
			expect: map[string]string{
				"GET /v3/notes/{bookId}":             "note list",
				"GET /v3/notes/{bookId}/{id}":        "note load",
				"POST /v3/notes/{bookId}/{id}/_pin":  "note create pin",
				"POST /v3/notes/{bookId}/{id}/_mute": "note create mute",
			},
		},
		// Readings both strategies share: a POST that reads beneath an item, a
		// record that holds lists, names that carry no entity, route syntax, a
		// method with no component of its own, verb words, and a verb after a run of keys.
		{
			def: "read-verb-item-def.json",
			expect: map[string]string{
				"GET /gadgets":                           "gadget list",
				"GET /gadgets/{gadgetId}":                "gadget load",
				"POST /gadgets/{gadgetId}/getLinkedTags": "gadget list get_linked_tags",
			},
		},
		{
			def: "record-array-def.json",
			expect: map[string]string{
				"GET /boards":               "board list",
				"GET /boards/{boardId}":     "board load",
				"GET /boards/{boardId}/acl": "board load acl",
				"GET /me":                   "account load",
				"GET /reports/latest":       "report load latest",
			},
		},
		{
			def: "generic-name-def.json",
			expect: map[string]string{
				"GET /boards/{boardId}":                    "board load",
				"POST /boards/{boardId}/rules/check":       "board create rule_check",
				"POST /notices/{noticeId}/pin{format}":     "notice create pin",
				"POST /notices/{noticeId}/retract{format}": "notice create retract",
				"GET /notices/{noticeId}{format}":          "notice load",
				"GET /units/{unitId}/teamgroups":           "team_group list",
				"POST /units/{unitId}/teamgroups":          "team_group create",
				"POST /v1/gadgets/validate":                "gadget create validate",
				"GET /v1/gadgets/{gadget}":                 "gadget load",
				"PATCH /v1/gadgets/{gadget}/owners":        "gadget patch owners",
				"GET /v2/kinds":                            "kind list",
				"GET /v2/readings":                         "reading list",
				"GET /v2/readings/{readingId}":             "reading load",
				"GET /v2/sensors":                          "sensor list",
				"GET /v2/zones":                            "zone list",
			},
		},
		{
			def: "route-syntax-def.json",
			expect: map[string]string{
				"GET /echo":                                      "echo load",
				"TRACE /echo":                                    "echo TRACE",
				"GET /labels/{labelId}":                          "label load",
				"DELETE /labels/{labelId}#keys":                  "label remove",
				"GET /lines/{lineId}":                            "line load",
				"GET /lines/{lineId}/stop/{stopId}":              "stop load",
				"DELETE /owners/{ownerId}/pets/${petId}":         "pet remove",
				"GET /owners/{ownerId}/pets/${petId}":            "pet load",
				"POST /walkers/{walkerId}/send_to_front{format}": "walker create send_to_front",
				"POST /walkers/{walkerId}/walks/reset{format}":   "walker create walk_reset",
				"GET /walkers/{walkerId}/walks{format}":          "walker load walk",
				"GET /walkers/{walkerId}{format}":                "walker load",
			},
		},
		{
			def: "same-path-record-def.json",
			expect: map[string]string{
				"GET /colors":           "color list",
				"GET /colors/{colorId}": "color load",
				"DELETE /gardens/{gardenId}/plot/{plotId}": "garden_plot remove",
				"GET /gardens/{gardenId}/plot/{plotId}":    "garden_plot load",
				"PUT /gardens/{gardenId}/plot/{plotId}":    "garden_plot update",
				"GET /shapes":                              "shape list",
				"GET /shapes/{shapeId}":                    "shape load",
				"GET /sizes":                               "size list",
				"GET /sizes/{sizeId}":                      "size load",
				"GET /staff/holidays":                      "holiday load",
				"DELETE /staff/holidays/{id}":              "holiday remove",
				"GET /staff/holidays/{id}":                 "holiday load",
			},
		},
		{
			def: "verb-word-def.json",
			expect: map[string]string{
				"GET /books":                         "book list",
				"GET /books/autocomplete":            "book list autocomplete",
				"GET /books/contains":                "book list contains",
				"GET /messages/{messageId}":          "message load",
				"PUT /messages/{messageId}/bypass":   "message update bypass",
				"GET /queues/{queueId}":              "queue load",
				"POST /queues/{queueId}/reorder":     "queue create reorder",
				"POST /queues/{queueId}/shuffle":     "queue create shuffle",
				"GET /uploads/{uploadId}":            "upload load",
				"POST /uploads/{uploadId}/finish":    "upload create finish",
				"GET /api/export":                    "export list",
				"POST /api/export":                   "export create",
				"GET /api/export/{exportId}":         "export load",
				"POST /api/export/{exportId}/upload": "export create upload",
				"POST /books/upload":                 "book create upload",
			},
		},
		{
			def: "keyed-verb-3-def.json",
			expect: map[string]string{
				"GET /shops/{owner}/{shop}":                    "shop list",
				"GET /shops/{owner}/{shop}/{orderNum}":         "order_detail load",
				"POST /shops/{owner}/{shop}/{orderNum}/cancel": "order_detail create cancel",
				"POST /shops/{owner}/{shop}/{orderNum}/retry":  "order_detail create retry",
			},
		},
		{
			def: "tag-key-def.json",
			expect: map[string]string{
				"GET /teams/{teamId}":                              "team load",
				"DELETE /teams/{teamId}/players/{playerId}":        "player remove",
				"POST /teams/{teamId}/players/{playerId}/activate": "player create activate",
				"GET /vaults/{vaultId}/o/{entry}":                  "object load",
			},
		},
		{
			def: "method-name-def.json",
			expect: map[string]string{
				"GET /rpc?method=acme.widgets.getInfo":       "widget load get_info",
				"GET /rpc?method=acme.widgets.search":        "widget list search",
				"GET /rpc?method=acme.gadgets.parts.getList": "part list get_list",
			},
		},
		{
			def: "singleton-part-def.json",
			expect: map[string]string{
				"GET /store/settings":               "setting load",
				"GET /store/settings/sort-rules":    "setting load sort_rules",
				"PUT /store/settings/sort-rules":    "setting update sort_rules",
				"DELETE /store/settings/sort-rules": "setting remove sort_rules",
				"PATCH /store/settings/theme":       "setting patch theme",
			},
		},
		{
			def: "item-read-def.json",
			expect: map[string]string{
				"GET /messages/{messageId}":                 "message load",
				"GET /messages/{messageId}/details":         "message load details",
				"GET /employees/{employeeId}/photo/{width}": "employee load photo",
				"GET /reports/{reportId}/contents":          "report load content",
			},
		},
		{
			def: "shared-selector-def.json",
			expect: map[string]string{
				"GET /widgets":           "widget list",
				"GET /catalog/widgets":   "widget list catalog_widgets",
				"GET /widgets/catalog":   "widget list catalog",
				"GET /widgets?view=full": "widget list",
				"GET /featured/widgets":  "widget list",
			},
		},
		{
			def: "version-verb-def.json",
			expect: map[string]string{
				"GET /api/v3/search":                 "search load",
				"POST /api/v3/stories/search":        "story list search",
				"GET /api/v3/stories/{story_id}":     "story load",
				"GET /api/v3/packages/conan/v1/ping": "conan load",
			},
		},
		{
			def: "empty-object-def.json",
			expect: map[string]string{
				"GET /repos/{owner}/{repo}/actions/secrets/{secret_name}":    "secret load",
				"PUT /repos/{owner}/{repo}/actions/secrets/{secret_name}":    "secret update",
				"DELETE /repos/{owner}/{repo}/actions/secrets/{secret_name}": "secret remove",
				"GET /repos/{owner}/{repo}/actions/runs/{run_id}":            "run load",
				"POST /repos/{owner}/{repo}/actions/runs/{run_id}/rerun":     "run create rerun",
			},
		},
		{
			def: "open-object-def.json",
			expect: map[string]string{
				"GET /holidays":         "leave_record list",
				"POST /holidays":        "leave_record create",
				"GET /holidays/{id}":    "leave_record load",
				"DELETE /holidays/{id}": "leave_record remove",
			},
		},
		{
			def: "path-extension-def.json",
			expect: map[string]string{
				"GET /widgets":                  "widget list",
				"GET /widgets/{widgetId}/parts": "part load",
				"GET /gadgets/{gadgetId}/parts": "part load",
			},
		},
		{
			def: "post-list-collision-def.json",
			expect: map[string]string{
				"GET /widgets/list":  "widget list list",
				"POST /widgets/list": "widget post list",
			},
		},
		{
			def: "second-method-def.json",
			expect: map[string]string{
				"GET /archive/orders":            "order list",
				"GET /orders":                    "order list",
				"GET /recipients/search":         "recipient list search",
				"GET /recipients/{recipient_id}": "recipient load",
				"POST /archive/orders":           "order create",
				"POST /recipients/search":        "recipient post search",
			},
		},
		{
			def: "cycle-union-def.json",
			expect: map[string]string{
				"GET /accounts/{id}": "account load",
				"GET /people/{id}":   "person load",
			},
		},
		{
			def: "reference-answer-def.json",
			expect: map[string]string{
				"GET /customers":                          "customer list",
				"GET /customers/{customer}":               "customer load",
				"GET /customers/{customer}/balance":       "customer load balance",
				"GET /customers/{customer}/tax_ids/{id}":  "customer load tax_ids",
				"GET /devices/{id}":                       "device load",
				"GET /devices/{device_id}/history/{id}":   "device_history_item load",
				"GET /users/{id}":                         "user load",
				"GET /users/{user_id}/history/{id}":       "user_history_item load",
				"PATCH /devices/{device_id}/history/{id}": "device_history_item patch",
				"PATCH /users/{user_id}/history/{id}":     "user_history_item patch",
			},
		},
		{
			def: "item-download-def.json",
			expect: map[string]string{
				"GET /shelves/{shelfId}":                "shelf load",
				"GET /shelves/{shelfId}/books":          "book list",
				"GET /shelves/{shelfId}/books/{bookId}": "book load",
				"GET /shelves/{shelfId}/cover":          "shelf load cover",
				"GET /shelves/{shelfId}/cover/{width}":  "shelf load cover",
				"PUT /shelves/{shelfId}/books/{bookId}": "book update",
			},
		},
		{
			def: "verb-noun-def.json",
			expect: map[string]string{
				"GET /account":                    "account load",
				"GET /c/{id}/show":                "category load",
				"GET /shows":                      "show list",
				"GET /shows/{id}":                 "show load",
				"GET /tokens":                     "token list",
				"POST /account/2/verify":          "account create verify",
				"POST /tokens/authorize":          "token create authorize",
				"GET /users/{userId}":             "user load",
				"PUT /users/{userId}/avatar/pick": "user update avatar_pick",
			},
		},
		{
			def: "dotted-part-def.json",
			expect: map[string]string{
				"GET /agents.{mode}.json":               "agent list",
				"GET /files/NOTICE.html.gz":             "notice load",
				"GET /store/keystore.p12":               "keystore load",
				"POST /config/org.example.alpha.Widget": "org create org_example_alpha_widget",
				"POST /config/org.example.beta.Gadget":  "org create",
			},
		},
		{
			def: "procedure-def.json",
			expect: map[string]string{
				"GET /#Action=GetWidgets":          "widget load get",
				"GET /records.get_entries":         "entry load get",
				"GET /records.metadata":            "record load",
				"POST /#Action=BatchDeleteWidgets": "widget create batch_delete",
				"POST /#Action=ListGadgets":        "gadget create list",
				"POST /#Action=Select":             "action_select create",
			},
		},
		{
			def: "blank-tag-def.json",
			expect: map[string]string{
				"GET /alerts":      "alert load",
				"GET /settings":    "setting load",
				"GET /suggestions": "suggestion load",
			},
		},
		{
			def: "dotted-method-def.json",
			expect: map[string]string{
				"GET /parcels.info":         "parcel load",
				"GET /parcels.list":         "parcel list",
				"GET /parcels.lookupByCode": "parcel load parcels_lookup_by_code",
				"GET /parcels.remote.info":  "parcel load parcels_remote_info",
				"GET /plugins.scopes.list":  "plugin list plugins_scopes_list",
				"GET /plugins.uninstall":    "plugin load plugins_uninstall",
				"GET /posters.landscape":    "poster load posters_landscape",
				"GET /posters.portrait":     "poster load",
				"GET /rooms.history":        "room list rooms_history",
				"POST /badges.revoke":       "badge create badges_revoke",
				"POST /parcels.delete":      "parcel create parcels_delete",
				"POST /parcels.upload":      "parcel create parcels_upload",
				"POST /rooms.archive":       "room create rooms_archive",
				"POST /rooms.create":        "room create",
				"POST /rooms.join":          "room create rooms_join",
			},
		},
		{
			def: "generated-name-def.json",
			expect: map[string]string{
				"GET /night_mode":       "night_mode load",
				"GET /saved_networks":   "saved_network list",
				"GET /v1/source/{name}": "source load",
				"POST /v1/prefix":       "prefix create",
			},
		},
		{
			def: "id-list-def.json",
			expect: map[string]string{
				"DELETE /groups/playlists/{id}/ids/{itemId}": "playlist remove ids",
				"GET /groups/playlists":                      "playlist list",
				"GET /groups/playlists/{id}":                 "playlist load",
				"GET /groups/playlists/{id}/ids":             "playlist load ids",
				"POST /groups/playlists/{id}/ids":            "playlist create ids",
			},
		},
		{
			def: "verb-tag-def.json",
			expect: map[string]string{
				"GET /archive/photos/{photoId}": "photo load",
				"GET /sso/okta/start":           "okta load start",
				"POST /archive/notes/search":    "note list search",
				"POST /archive/photos/search":   "photo list search",
				"POST /library/books/search":    "book list search",
			},
		},
		{
			def: "trailing-verb-def.json",
			expect: map[string]string{
				"GET /snoozes":                            "snooze list",
				"POST /alerts/snooze":                     "alert create snooze",
				"POST /caches/clear":                      "cache create clear",
				"POST /drones/enroll":                     "drone create enroll",
				"POST /journals/compact":                  "journal create compact",
				"POST /nodes/{nodeId}/certificate/rotate": "node create certificate_rotate",
				"POST /pools/warm":                        "pool create warm",
				"POST /secrets/rotate":                    "secret create rotate",
				"POST /tickets/resolve":                   "ticket create resolve",
				"POST /tickets/unresolve":                 "ticket create unresolve",
				"POST /uploads/finalize":                  "upload create finalize",
			},
		},
		{
			def: "se-plural-def.json",
			expect: map[string]string{
				"GET /addresses":          "address list",
				"GET /clauses/{clauseId}": "clause load",
				"GET /leases":             "lease list",
				"GET /leases/{leaseId}":   "lease load",
				"GET /purposes":           "purpose list",
				"GET /statuses":           "status list",
				"GET /tool_uses":          "tool_use list",
			},
		},
		{
			def: "schema-pointer-def.json",
			expect: map[string]string{
				"GET /gardens/{gardenId}":                  "garden load",
				"GET /gardens/{gardenId}/pages/bed_totals": "bed_total load",
			},
		},
		{
			def: "two-letter-def.json",
			expect: map[string]string{
				"GET /db": "db load",
				"GET /me": "me load",
				"GET /x":  "xnt load",
			},
		},
		{
			def: "codename-def.json",
			expect: map[string]string{
				"GET /robots/{id}/nova/lifecycle":               "robot_lifecycle load",
				"GET /robots/{id}/zeta/lifecycle":               "robot_lifecycle load zeta",
				"POST /robots/{id}/nova/dock":                   "managed_robot_docking create",
				"POST /robots/{id}/nova/lifecycle":              "robot_lifecycle create",
				"POST /robots/{id}/nova/tasks/{taskId}/replies": "robot_task create",
				"POST /robots/{id}/zeta/lifecycle":              "robot_lifecycle create zeta",
				"POST /robots/{id}/zeta/tasks/{taskId}/replies": "robot_task create zeta",
			},
		},
		{
			def: "deprecated-twin-def.json",
			expect: map[string]string{
				"GET /studio/widgets":                     "widget list",
				"GET /old/widgets":                        "widget list old",
				"GET /studio/widgets/{widgetId}":          "widget load",
				"POST /studio/widgets/{widgetId}/archive": "widget create archive",
				"POST /old/widgets/{widgetId}/archive":    "widget create old_archive",
				"POST /studio/widgets/{widgetId}/pause":   "widget create pause",
				"POST /old/widgets/{widgetId}/pause":      "widget create pause",
				"POST /studio/widgets/{widgetId}/resume":  "widget create resume",
				"POST /old/widgets/{widgetId}/resume":     "widget create resume",
			},
		},
		{
			def: "namespace-collection-def.json",
			expect: map[string]string{
				"GET /networking/spaces":                         "networking_space load",
				"POST /networking/spaces":                        "networking_space create",
				"GET /networking/spaces/{spaceId}":               "networking_space load",
				"POST /networking/spaces/{spaceId}/archive":      "networking_space create archive",
				"GET /observability/spaces":                      "observability_space load",
				"DELETE /observability/spaces/{spaceId}":         "observability_space remove",
				"POST /observability/spaces/{spaceId}/archive":   "observability_space create archive",
				"GET /store/books":                               "book list",
				"GET /catalog/books":                             "book list catalog",
				"GET /environments":                              "environment list",
				"GET /environments/{environmentId}":              "environment load",
				"GET /verify/environments":                       "verify_environment load",
				"POST /verify/environments":                      "verify_environment create",
				"PATCH /verify/environments/{environmentId}":     "verify_environment patch",
				"GET /v1/gadgets":                                "gadget load v1",
				"GET /v2/gadgets":                                "gadget load",
				"GET /files/{fileId}":                            "file load",
				"GET /folders/{folderId}/files/{fileId}":         "file load",
				"GET /north/zones":                               "north_zone list",
				"GET /south/zones/{zoneId}":                      "south_zone load",
				"GET /apps/{appId}/deployments":                  "app_deployment list",
				"GET /sites/{siteId}/deployments/{deploymentId}": "site_deployment load",
				"GET /pages/{pageId}/components":                 "component list",
				"GET /pages/{pageId}/components/{componentId}":   "component load",
				"GET /groups/{groupId}/components":               "group_component list",
				"GET /teams/{teamId}/members":                    "team_member list",
				"GET /orgs/{orgId}/members":                      "member load",
				"GET /orgs/{orgId}/members/{memberId}":           "member load",
				"GET /2/messages":                                "message list",
				"GET /2/messages/{messageId}":                    "message load",
				"GET /2/rooms/{roomId}/messages":                 "room_message list",
				"GET /3ds/sessions/{sessionId}":                  "n3ds_session load",
				"GET /web/sessions/{sessionId}":                  "web_session load",
			},
		},
		{
			def: "path-methods-def.json",
			expect: map[string]string{
				"GET /gauges":                                "gauge list",
				"PATCH /gauges/{gaugeId}":                    "gauge patch",
				"PUT /locks/{lockId}":                        "lock update",
				"PATCH /locks/{lockId}":                      "lock patch",
				"PUT /doors/{doorId}":                        "door update",
				"PATCH /doors/{doorId}":                      "door patch",
				"POST /meters/{meterId}/readings":            "reading create",
				"GET /meters/{meterId}/readings/{readingId}": "reading load",
				"GET /yards/{yardId}/crates":                 "parcel list",
				"GET /yards/{yardId}/crates/{crateId}":       "parcel load",
			},
		},
		{
			def: "created-answer-def.json",
			expect: map[string]string{
				"POST /badges":      "badge create",
				"POST /transcripts": "transcript create",
			},
		},
		{
			def: "record-envelope-def.json",
			expect: map[string]string{
				"GET /monitors/{monitorId}":    "monitor load",
				"POST /observe/samples/search": "sample list search",
			},
		},
		{
			def: "record-copies-def.json",
			expect: map[string]string{
				"GET /gauges":             "gauge list",
				"GET /gauges/{gaugeId}":   "gauge load",
				"GET /jobs/{jobId}":       "job load",
				"PATCH /gauges/{gaugeId}": "gauge patch",
				"POST /gauges":            "gauge create",
				"POST /jobs":              "job create",
			},
		},
		{
			def: "command-answer-def.json",
			expect: map[string]string{
				"GET /tasks/{task_id}":                     "task load",
				"POST /tasks/{task_id}/handled":            "task create handled",
				"POST /agents/{agent_id}/desk/marked_read": "agent create desk_marked_read",
				"POST /agents/{agent_id}/desk/opened":      "agent create desk_opened",
				"POST /agents/{agent_id}/lab/marked_read":  "agent create lab_marked_read",
				"GET /reports/{report_id}":                 "report load",
				"POST /reports/{report_id}/summary":        "report create summary",
				"GET /calls/{call_id}":                     "call load",
				"POST /calls/{call_id}/recordings":         "recording create",
				"POST /calls/{call_id}/recordings/urls":    "recording create urls",
				"POST /calls/{call_id}/transcript":         "call create transcript",
			},
		},
		{
			def: "list-answer-def.json",
			expect: map[string]string{
				"GET /agent_apps":         "agent_app list",
				"GET /agent_skills":       "agent_skill list",
				"GET /dreams":             "dream list",
				"GET /readings":           "reading load",
				"POST /reports/search":    "report load search",
				"GET /settings":           "setting load",
				"GET /workspace_activity": "workspace_activity load",
			},
		},
		{
			def: "load-points-def.json",
			expect: map[string]string{
				"GET /dials/{dialId}":                  "dial load",
				"GET /panels/{panelId}/dials/{dialId}": "dial load",
				"POST /dials":                          "dial create",
				"POST /panels/{panelId}/dials":         "dial create",
			},
		},
		{
			def: "load-drops-def.json",
			expect: map[string]string{
				"GET /alerts":                "alert list",
				"GET /alerts/{alert_id}":     "alert load",
				"GET /monitors/{monitor_id}": "monitor load",
			},
		},
	}

	for _, ruling := range rulings {
		t.Run(ruling.def, func(t *testing.T) {
			folder := stageGuideEntry(t, t.TempDir(), "")
			res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
				"model": map[string]any{"name": "rulings", "def": ruling.def},
				"build": map[string]any{"spec": map[string]any{"base": "../ts/test/rulings"}},
				"ctrl": map[string]any{"step": map[string]any{
					"parse": true, "guide": true, "transformers": false,
					"builders": false, "generate": false,
				}},
			})
			if err != nil || res == nil || !res.OK {
				t.Fatalf("generate failed: err=%v res=%+v", err, res)
			}
			got := rulingOwners(res.Guide)
			for route, want := range ruling.expect {
				if got[route] != want {
					t.Errorf("%s = %q, want %q", route, got[route], want)
				}
			}
		})
	}
}

// Mirrors the TS `namespace-prefix-def.json fields` case.
func TestRulingNamespaceFields(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "namespace-prefix-")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, OutPrefix: "namespace-prefix-", Strategy: "heuristic01"}).
		Generate(map[string]any{
			"model": map[string]any{"name": "namespace-prefix", "def": "namespace-prefix-def.json"},
			"build": map[string]any{"spec": map[string]any{"base": "../ts/test/def"}},
			"ctrl": map[string]any{"step": map[string]any{
				"parse": true, "guide": true, "transformers": true,
				"builders": false, "generate": false,
			}},
		})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}
	entities := res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
	store, _ := entities["store"].(map[string]any)
	fields, _ := store["fields"].(map[string]any)
	if got, want := sortedKeys(fields), []string{"id", "name", "rank"}; !reflect.DeepEqual(got, want) {
		t.Errorf("store fields = %v, want %v", got, want)
	}
}

func TestRulingCollisionTransforms(t *testing.T) {
	folder := stageGuideEntry(t, t.TempDir(), "")
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "rulings", "def": "post-list-collision-def.json"},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/rulings"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": false,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}
	ent, _ := res.Guide["entity"].(map[string]any)["widget"].(map[string]any)
	ops, _ := ent["path"].(map[string]any)["/widgets/list"].(map[string]any)["op"].(map[string]any)
	for opname, want := range map[string]string{"list": "`body.items`", "post": "`body.data`"} {
		op, _ := ops[opname].(map[string]any)
		transform, _ := op["transform"].(map[string]any)
		if got := safeStr(transform["res"]); got != want {
			t.Errorf("%s transform res = %q, want %q", opname, got, want)
		}
	}
}

// Mirrors the TS `cycle-union-def.json unions` case.
func TestRulingCycleUnion(t *testing.T) {
	entities := rulingEntities(t, "cycle-union-def.json")
	for _, row := range []struct {
		entity, field string
		want          map[string]any
	}{
		{"account", "limit", map[string]any{"count": 1, "branches": 3, "depth": 0}},
		{"account", "owner", map[string]any{"count": 2, "branches": 3, "depth": 6}},
		{"person", "account", map[string]any{"count": 2, "branches": 3, "depth": 4}},
	} {
		field, _ := rulingFields(entities, row.entity)[row.field].(map[string]any)
		if got := field["union"]; !reflect.DeepEqual(got, row.want) {
			t.Errorf("%s.%s union = %v, want %v", row.entity, row.field, got, row.want)
		}
	}
}

// Mirrors the TS `second-method-def.json points` case.
func TestRulingSecondMethod(t *testing.T) {
	entry := "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./base-guide.aontu\"\n" +
		"guide: entity: order: path: \"/archive/orders\": op: create: active: false\n" +
		"guide: entity: order: path: \"/archive/orders\": op: post: {\n  method: \"POST\"\n" +
		"  op: \"list\"\n  transform: res: \"`body.result`\"\n  body: media: \"text/plain\"\n}\n"
	res := rulingModel(t, "second-method-def.json", entry)
	entities := modelEntities(res)
	joined := func(list any) string {
		out := []string{}
		switch items := list.(type) {
		case []string:
			out = items
		case []any:
			for _, item := range items {
				out = append(out, safeStr(item))
			}
		}
		return strings.Join(out, ",")
	}
	points := func(ename string) map[string][]string {
		out := map[string][]string{}
		ops, _ := entities[ename].(map[string]any)["op"].(map[string]any)
		list, _ := ops["list"].(map[string]any)
		pts, _ := list["points"].([]any)
		for _, pt := range pts {
			point, _ := pt.(map[string]any)
			q, _ := point["q"].(map[string]any)
			tr, _ := point["t"].(map[string]any)
			rb, _ := point["rb"].(map[string]any)
			body := safeStr(rb["media"])
			if body == "" {
				body = joined(point["bf"])
			}
			out[safeStr(point["m"])+" "+safeStr(point["o"])] = []string{safeStr(q["$action"]),
				joined(q["exist"]), safeStr(tr["res"]), body}
		}
		return out
	}
	if got, want := points("recipient"), (map[string][]string{
		"GET /recipients/search":  {"search", "", "`body.result`", ""},
		"POST /recipients/search": {"post_search", "", "`body.result`", "conditions,list_id"},
	}); !reflect.DeepEqual(got, want) {
		t.Errorf("recipient points = %v, want %v", got, want)
	}
	if got, want := points("order"), (map[string][]string{
		"GET /archive/orders":  {"", "q", "`body.result`", ""},
		"GET /orders":          {"", "", "`body.result`", ""},
		"POST /archive/orders": {"archive", "", "`body.result`", "text/plain"},
	}); !reflect.DeepEqual(got, want) {
		t.Errorf("order points = %v, want %v", got, want)
	}
	if ops, _ := entities["order"].(map[string]any)["op"].(map[string]any); ops["create"] != nil {
		t.Errorf("the switched-off create is an operation: %v", ops["create"])
	}
	if notes := warningNotes(res); len(notes) != 0 {
		t.Errorf("warnings = %v, want none", notes)
	}
}

// The entities of a fixture's transformed model.
func rulingEntities(t *testing.T, def string) map[string]any {
	t.Helper()
	return modelEntities(rulingModel(t, def, ""))
}

func modelEntities(res *ApiDefResult) map[string]any {
	return res.ApiModel["main"].(map[string]any)["kit"].(map[string]any)["entity"].(map[string]any)
}

func rulingModel(t *testing.T, def string, entry string) *ApiDefResult {
	t.Helper()
	folder := t.TempDir()
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "rulings", "def": def},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/rulings"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": true,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}
	return res
}

func rulingFields(entities map[string]any, name string) map[string]any {
	ent, _ := entities[name].(map[string]any)
	fields, _ := ent["fields"].(map[string]any)
	return fields
}

// Mirrors the TS `created-answer-def.json fields` case.
func TestRulingCreatedAnswerFields(t *testing.T) {
	entities := rulingEntities(t, "created-answer-def.json")
	transcript := rulingFields(entities, "transcript")
	want := []string{"createdAt", "fileName", "interviewId", "locale", "transcriptId"}
	if got := sortedKeys(transcript); !reflect.DeepEqual(got, want) {
		t.Errorf("transcript fields = %v, want %v", got, want)
	}
	if id, _ := transcript["transcriptId"].(map[string]any); id["r"] != true {
		t.Errorf("transcriptId r = %v, want true", id["r"])
	}
	if got, want := sortedKeys(rulingFields(entities, "badge")), []string{"id", "label"}; !reflect.DeepEqual(got, want) {
		t.Errorf("badge fields = %v, want %v", got, want)
	}
}

// Mirrors the TS `record-envelope-def.json fields` case.
func TestRulingRecordEnvelopeFields(t *testing.T) {
	entities := rulingEntities(t, "record-envelope-def.json")
	monitor := rulingFields(entities, "monitor")
	if got, want := sortedKeys(monitor), []string{"id", "name", "threshold"}; !reflect.DeepEqual(got, want) {
		t.Errorf("monitor fields = %v, want %v", got, want)
	}
	if id, _ := monitor["id"].(map[string]any); id["r"] != true {
		t.Errorf("monitor id r = %v, want true", id["r"])
	}
	if got, want := sortedKeys(rulingFields(entities, "sample")), []string{"at", "value"}; !reflect.DeepEqual(got, want) {
		t.Errorf("sample fields = %v, want %v", got, want)
	}
}

// Mirrors the TS `nested-envelope-def.json fields` case.
func TestRulingNestedEnvelopeFields(t *testing.T) {
	res := rulingModel(t, "nested-envelope-def.json", "")
	entities := modelEntities(res)
	for name, want := range map[string][]string{
		"budget": {"id", "name"}, "payee": {"id", "name"}, "app": {"Id", "Name"},
		"setting": {"language", "theme"}, "template": {"fields", "id", "pages"},
		"account": {"account_ref", "title"},
	} {
		if got := sortedKeys(rulingFields(entities, name)); !reflect.DeepEqual(got, want) {
			t.Errorf("%s fields = %v, want %v", name, got, want)
		}
	}
	account, _ := entities["account"].(map[string]any)
	if id, _ := account["id"].(map[string]any); id["field"] != "account_ref" {
		t.Errorf("account id = %v, want the field account_ref", id)
	}
	want := []string{"create POST /budgets/{budget_id}/payees reads `body.data.payee` and drops `server_knowledge`: " +
		"declare the one it reads in guide.aontu"}
	reads := slices.DeleteFunc(warningNotes(res), func(note string) bool { return !strings.Contains(note, " reads ") })
	if !reflect.DeepEqual(reads, want) {
		t.Errorf("warnings = %q, want %q", reads, want)
	}
}

// Mirrors the TS `example-shape-def.json fields` case.
func TestRulingExampleShapeFields(t *testing.T) {
	entities := rulingEntities(t, "example-shape-def.json")
	for name, want := range map[string]map[string]any{
		"genre":   {"name": "`$STRING`", "slug": "`$STRING`"},
		"group":   {"id": "`$INTEGER`", "name": "`$STRING`"},
		"label":   {"id": "`$INTEGER`", "name": "`$STRING`"},
		"setting": {"emails": "`$ARRAY`", "mode": "`$STRING`", "muted": "`$BOOLEAN`"},
	} {
		got := map[string]any{}
		for field, entry := range rulingFields(entities, name) {
			held, _ := entry.(map[string]any)
			got[field] = held["t"]
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s fields = %v, want %v", name, got, want)
		}
	}
	label, _ := entities["label"].(map[string]any)
	ops, _ := label["op"].(map[string]any)
	if got, want := sortedKeys(ops), []string{"list", "load"}; !reflect.DeepEqual(got, want) {
		t.Errorf("label ops = %v, want %v", got, want)
	}
	if got, want := requiredFields(rulingFields(entities, "label")), []string{"id", "name"}; !reflect.DeepEqual(got, want) {
		t.Errorf("label requires %v, want %v", got, want)
	}
}

// Mirrors the TS `record-copies-def.json requiredness` case.
func TestRulingRecordCopiesRequired(t *testing.T) {
	entities := rulingEntities(t, "record-copies-def.json")
	fields := rulingFields(entities, "gauge")
	if got, want := sortedKeys(fields), []string{"firingGroups", "id", "name", "unit"}; !reflect.DeepEqual(got, want) {
		t.Errorf("gauge fields = %v, want %v", got, want)
	}
	if got, want := requiredFields(fields), []string{"id", "name"}; !reflect.DeepEqual(got, want) {
		t.Errorf("gauge required = %v, want %v", got, want)
	}
	firing, _ := fields["firingGroups"].(map[string]any)
	op, _ := firing["op"].(map[string]any)
	if got, want := op["list"], map[string]any{"req": true, "type": "`$INTEGER`"}; !reflect.DeepEqual(got, want) {
		t.Errorf("firingGroups op.list = %v, want %v", got, want)
	}

	job := rulingFields(entities, "job")
	if got, want := sortedKeys(job), []string{"duplicate", "id", "jobId", "kind", "status"}; !reflect.DeepEqual(got, want) {
		t.Errorf("job fields = %v, want %v", got, want)
	}
	if got, want := requiredFields(job), []string{"id", "kind", "status"}; !reflect.DeepEqual(got, want) {
		t.Errorf("job required = %v, want %v", got, want)
	}
}

// Mirrors the TS `load-points-def.json requiredness` case.
func TestRulingLoadPointsRequired(t *testing.T) {
	dial := rulingFields(rulingEntities(t, "load-points-def.json"), "dial")
	if got, want := requiredFields(dial), []string{"hue", "id"}; !reflect.DeepEqual(got, want) {
		t.Errorf("dial required = %v, want %v", got, want)
	}
	label, _ := dial["label"].(map[string]any)
	if op, _ := label["op"].(map[string]any); 0 < len(op) {
		t.Errorf("label op = %v, want none", op)
	}
	hue, _ := dial["hue"].(map[string]any)
	if got, want := hue["op"], map[string]any{"create": map[string]any{"req": false, "type": "`$STRING`"}}; !reflect.DeepEqual(got, want) {
		t.Errorf("hue op = %v, want %v", got, want)
	}
}

// Mirrors the TS `load-points-def.json request types` case.
func TestRulingRequestTypes(t *testing.T) {
	dial := rulingFields(rulingEntities(t, "load-points-def.json"), "dial")
	mark, _ := dial["mark"].(map[string]any)
	if got, want := mark["t"], any("`$OBJECT`"); got != want {
		t.Errorf("mark type = %v, want %v", got, want)
	}
	if got, want := mark["op"], map[string]any{"create": map[string]any{"req": false, "type": "`$STRING`"}}; !reflect.DeepEqual(got, want) {
		t.Errorf("mark op = %v, want %v", got, want)
	}
	unit, _ := dial["unit"].(map[string]any)
	if op, _ := unit["op"].(map[string]any); 0 < len(op) {
		t.Errorf("unit op = %v, want none", op)
	}
}

func requiredFields(fields map[string]any) []string {
	required := []string{}
	for _, name := range sortedKeys(fields) {
		if field, _ := fields[name].(map[string]any); field["r"] == true {
			required = append(required, name)
		}
	}
	return required
}

func rulingGuide(t *testing.T, def string, entry string) *ApiDefResult {
	t.Helper()
	folder := t.TempDir()
	if err := writeGuideEntry(folder, "", entry); err != nil {
		t.Fatal(err)
	}
	return rulingGuideAt(t, folder, def)
}

func rulingGuideAt(t *testing.T, folder string, def string) *ApiDefResult {
	t.Helper()
	res, err := NewApiDef(ApiDefOptions{Folder: folder, Strategy: "heuristic01"}).Generate(map[string]any{
		"model": map[string]any{"name": "rulings", "def": def},
		"build": map[string]any{"spec": map[string]any{"base": "../ts/test/rulings"}},
		"ctrl": map[string]any{"step": map[string]any{
			"parse": true, "guide": true, "transformers": false,
			"builders": false, "generate": false,
		}},
	})
	if err != nil || res == nil || !res.OK {
		t.Fatalf("generate failed: err=%v", err)
	}
	return res
}

func warningNotes(res *ApiDefResult) []string {
	notes := []string{}
	for _, w := range res.Ctx.Warn.History() {
		notes = append(notes, safeStr(w["note"]))
	}
	return notes
}

// Mirrors the TS `list-answer-def.json transforms` case.
func TestRulingListAnswer(t *testing.T) {
	res := rulingGuide(t, "list-answer-def.json", "")
	entities, _ := res.Guide["entity"].(map[string]any)
	read := func(ent, path, name string) any {
		e, _ := entities[ent].(map[string]any)
		p, _ := e["path"].(map[string]any)[path].(map[string]any)
		op, _ := p["op"].(map[string]any)[name].(map[string]any)
		transform, _ := op["transform"].(map[string]any)
		return transform["res"]
	}
	for _, c := range []struct {
		ent, path, op string
		want          any
	}{
		{"dream", "/dreams", "list", "`body.dreams`"},
		{"agent_skill", "/agent_skills", "list", "`body.skills`"},
		{"agent_app", "/agent_apps", "list", "`body.items`"},
		{"setting", "/settings", "load", nil},
		{"workspace_activity", "/workspace_activity", "load", nil},
	} {
		if got := read(c.ent, c.path, c.op); got != c.want {
			t.Errorf("%s %s transform res = %v, want %v", c.op, c.path, got, c.want)
		}
	}
	want := []string{
		"list GET /agent_apps reads `body.items` and drops `install_targets`: " +
			"declare the one it reads in guide.aontu",
		"list GET /agent_skills reads `body.skills` and drops `agents`: " +
			"declare the one it reads in guide.aontu",
	}
	if got := warningNotes(res); !reflect.DeepEqual(got, want) {
		t.Errorf("warnings = %q, want %q", got, want)
	}
}

// Mirrors the TS `load-drops-def.json warnings` case. The Go pipeline runs
// without a logger, so the resolved note is checked on settleReadWarnings.
func TestRulingLoadDrops(t *testing.T) {
	drops := "load GET /alerts/{alert_id} reads `body.alert` and drops `activations`"

	res := rulingGuide(t, "load-drops-def.json", "")
	if got, want := warningNotes(res), []string{drops + ": declare the one it reads in guide.aontu"}; !reflect.DeepEqual(got, want) {
		t.Errorf("warnings = %q, want %q", got, want)
	}

	settled := rulingGuide(t, "load-drops-def.json", "@\"@voxgig/apidef/model/guide.aontu\"\n"+
		"@\"./base-guide.aontu\"\n"+
		"guide: entity: alert: path: '/alerts/{alert_id}': op: load: transform: res: '`body.alert`'\n")
	if got := warningNotes(settled); 0 < len(got) {
		t.Errorf("settled warnings = %q, want none", got)
	}

	rec := &levelLog{}
	ctx := &ApiDefContext{Log: rec, Warn: MakeWarner("warning", nil), Settle: []ReadWarning{
		{Method: "GET", Path: "/alerts/{alert_id}", Subject: drops, Advice: "declare the one it reads in guide.aontu"},
		{Method: "GET", Path: "/monitors/{monitor_id}", Subject: "load GET /monitors/{monitor_id}", Advice: "declare"},
	}}
	ops := func(path string, op map[string]any) map[string]any {
		return map[string]any{"path": map[string]any{path: map[string]any{"op": op}}}
	}
	guide := map[string]any{"entity": map[string]any{
		"alert":   ops("/alerts/{alert_id}", map[string]any{"load": map[string]any{"method": "GET"}}),
		"monitor": ops("/monitors/{monitor_id}", map[string]any{"load": map[string]any{"method": "GET"}}),
	}}
	project := map[string]any{"entity": map[string]any{
		"alert": ops("/alerts/{alert_id}", map[string]any{"load": map[string]any{
			"transform": map[string]any{"res": "`body.alert`"}}}),
	}}
	settleReadWarnings(ctx, guide, project)
	if want := []string{"info map[note:" + drops + ": resolved in guide.aontu point:warning-resolved]"}; !reflect.DeepEqual(rec.calls, want) {
		t.Errorf("log = %q, want %q", rec.calls, want)
	}
	if got := ctx.Warn.History(); 1 != len(got) || "load GET /monitors/{monitor_id}: declare" != got[0]["note"] {
		t.Errorf("warnings = %v", got)
	}
}

// Mirrors the TS `load-drops-def.json nested base guide` case.
func TestRulingLoadDropsNested(t *testing.T) {
	drops := "load GET /alerts/{alert_id} reads `body.alert` and drops `activations`"
	nested := func(entry string) (*ApiDefResult, string) {
		folder := t.TempDir()
		if err := writeGuideEntry(folder, "", "@\"@voxgig/apidef/model/guide.aontu\"\n@\"./shared.aontu\"\n"+entry); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(folder, "guide", "shared.aontu"), []byte("@\"./base-guide.aontu\"\n"), 0644); err != nil {
			t.Fatal(err)
		}
		return rulingGuideAt(t, folder, "load-drops-def.json"), folder
	}

	res, folder := nested("")
	if got, want := warningNotes(res), []string{drops + ": declare the one it reads in guide.aontu"}; !reflect.DeepEqual(got, want) {
		t.Errorf("warnings = %q, want %q", got, want)
	}
	base, err := os.ReadFile(filepath.Join(folder, "guide", "base-guide.aontu"))
	if err != nil || !strings.Contains(string(base), "op: load: transform: res: *(\"`body.alert`\")|top") {
		t.Errorf("base guide lost its read: err=%v", err)
	}

	settled, _ := nested("guide: entity: alert: path: '/alerts/{alert_id}': op: load: transform: res: '`body.alert`'\n")
	if got := warningNotes(settled); 0 < len(got) {
		t.Errorf("settled warnings = %q, want none", got)
	}
}
