# Reference: the guide model

The guide is the output of the classification stage (`result.guide`, also
written as `base-guide.aontu`). It records *which paths belong to which
entity* and *how each method was classified*, with a `why_*` trace for every
decision. Types live in [`ts/src/types.ts`](../../ts/src/types.ts) (`Guide`,
`GuideEntity`, `GuidePath`, `GuidePathOp`, …).

## Shape

```
guide
├─ entity { <name>: GuideEntity }
├─ security { <name>: GuideSecurity }
├─ require [ { <scheme>: [ <scope> ] } ]
├─ server { <name>: GuideServer }
├─ area { <name>: { active? } }
├─ leave GuideLeave
├─ metrics GuideMetrics
└─ control {}
```

The heuristic writes `entity` and `metrics`. The `security` and `server`
sections are yours alone: they declare
[security schemes and servers the definition omits](#security-schemes-and-servers-the-definition-omits).
So is `require`, which says
[what every operation requires](#what-every-operation-requires), and
`leave`, whose switches
[leave operations out](#leaving-operations-out) by what the definition says
of them, and so are `area` and an entity's `relation` and `area`, which
correct [relations and areas](#relations-and-areas).

### `GuideEntity`

| field | type | meaning |
|-------|------|---------|
| `name` | `string` | canonical entity name (singular) |
| `orig` | `string` | original source name/component it derived from |
| `session` | `GuideSession?` | present when the entity is a [transfer session](#transfer-sessions) |
| `relation` | `{ [entity]: { active?, kind?, via? } }?` | corrections to the entity's [links to other entities](#relations-and-areas); never written by the heuristic |
| `area` | `string` or `false` | the entity's [area](#relations-and-areas), or none, in place of the one read from its paths; never written by the heuristic |
| `path` | `{ [pathStr]: GuidePath }` | the source paths assigned to this entity |

### `GuidePath`

| field | type | meaning |
|-------|------|---------|
| `why_path` | `string[]` | trace of why this path joined this entity |
| `action` | `{ [name]: GuidePathAction }` | present when the path is an entity *action* |
| `rename.param` | `{ [orig]: target }` | path parameter renames (e.g. `moon_id` → `id`) |
| `rename.query` | `{ [orig]: target }` | query argument renames; see [Query, header, and cookie names](#query-header-and-cookie-names) |
| `rename.header` | `{ [orig]: target }` | header argument renames |
| `rename.cookie` | `{ [orig]: target }` | cookie argument renames |
| `op` | `{ [opname]: GuidePathOp }` | operations this path/method produces, keyed by operation; a second method for one operation has [a key of its own](#two-methods-for-one-operation) |

### `GuidePathAction`

| field | type | meaning |
|-------|------|---------|
| `active` | `boolean?` | `false` switches the action off: its points carry no `$action` |
| `binary` | `object?` | the [file slot](#file-slots) the action's binary points describe |

The heuristic writes an action it rejects as `active: *false`, with a comment
saying why, rather than leaving it out, so `active: true` in `guide.aontu`
switches it back on. A collection named for a verb, such as `/api/upload`
beside `/api/upload/{upload_id}`, is one: its action is written switched off,
and `POST /api/upload` is the entity's plain `create`.

The comment names the reason:

| reason | the action switched off |
|--------|-------------------------|
| `own-collection` | an action named for the entity its path lands on, as `upload` is |
| `deprecated-twin` | the action of a deprecated route that shares a current route's selector, replaced by its namespace joined to the action (`clawder_archive` for `archive`) |
| `same-path` | an action a joined path brings to a path its new entity already holds, which keeps its own (see [Methods of one path](#methods-of-one-path)) |

### `GuidePathOp`

| field | type | meaning |
|-------|------|---------|
| `method` | `string` | HTTP method (`GET`, `POST`, …) |
| `op` | `string?` | the operation, where the key isn't one: `load`, `list`, `create`, `update`, `remove`, or `patch` (see [Two methods for one operation](#two-methods-for-one-operation)) |
| `why_op` | `string[]` | trace of the CRUD classification |
| `transform.res` | `string` or `list` | response envelope unwrap (e.g. `` `body.planet` ``) when the response wraps the entity, or a struct transform when each item of a list wraps the record; the entity's fields come from the record it reads, whether the base guide or the entry guide sets it (see [Response envelopes](#response-envelopes)) |
| `transform.req` | `object` or `string` | request envelope wrap when the body wraps the entity; a string names the field a JSON array body is sent from. The base guide never writes it, so it is yours to set (see the model's `t.req`) |
| `transform.page` | `object` | where a list's page keeps its `total`, `cursor`, `more` flag and `next` link, how many `pages` there are and the `size` of each, all body paths beside the records `transform.res` reads (see [Response envelopes](#response-envelopes)) |
| `body.media` | `string` | the media type the request body is sent as; the base guide never writes it, so it is yours to set (see the model's `rb`) |
| `response.media` | `string` | the media type to ask a success response for; likewise yours to set (see the model's `rs`) |
| `link` | map | the links to a file that the operation's answer hands out, keyed by where the answer holds each URL (see [Links to a file](#links-to-a-file)) |

A JSON request body that is an array is sent from one field of the request
data, so a point whose guide entry sets no `transform.req` gets the model
`t.req` `` `reqdata.<field>` ``. The body is the one `body.media` names, else
the JSON media type the body step prefers, so choosing a media type also
chooses whether the body is an array. The field is the plural of the record
the items name: their component, or the one component their `allOf` parts
name, cleaned as an entity name is, so `SmsMessageRequest` gives
`sms_messages`, or else the entity's own name. A name that would start with
a digit starts with `n`, so `123ItemRequest` gives `n123_items`. When an
argument of the operation has that name, or another route of the entity has
a field under that name, in what it sends or in what it answers, the field is
`<record>_list` instead, so `notes` becomes `note_list`. So it is when another
route already sends an array of another type from that name, such as one that
may be null beside one that may not, or sends one from it as a required body
where this body is optional, or the reverse. A PATCH route that joins `update` is
checked against the routes it joins. An array schema wrapped in `allOf`, or
in a `oneOf` or `anyOf` of one member beside any member only null passes (a
`null` type, a `const` or `enum` of null alone, an `allOf` with such a part,
or a `oneOf` or `anyOf` of such members), counts as an array, with its items
taken from whichever part states them. So does a schema with no type whose
`const` is an array, or whose `enum` values all are, and a `oneOf` or `anyOf`
whose members, but for those only null passes, each admit nothing but arrays
and null; a member whose type list also names another type, such as `string`,
makes it no array. Its
items count only where every member's items name one component, so the field
is otherwise named from the entity. It may be null only where
the schema's own type, `const` and `enum` admit null, every `allOf` part
does, exactly one member of a `oneOf` does, and some member of an `anyOf`
does. A noun in `-o` that takes `-es`, such as `hero`, gives `heroes`,
and the rest take `-s`, such as `photos`; an irregular noun takes its own
plural, so `ox` gives `oxen` and `sheep` stays `sheep`. A `transform.req` in
the guide entry file replaces the default and names the field the model
declares.
`` `reqdata.messages` `` declares `messages`, and `` `reqdata` `` sends the
input as it is, with no field. The base guide writes no `transform.req`, so
every one in the unified guide is one you set, and it stands whatever media
type `body.media` names. A point with none takes one from the body it sends,
the one `body.media` names or else the preferred one: the array's field, the
record under the entity's name when that is all the body holds, a closed
body's own properties, or `` `reqdata` ``. The model's `t.req` shows the one
taken.

### `GuideMetrics`

`metrics.count` totals `entity`, `path`, `method`, `tag`, `cmp`, and
`origcmprefs`; `metrics.found` records the components (`cmp`) and tags (`tag`)
encountered. These power sanity checks (e.g. the `PATH MISMATCH` guard that
confirms every source method was classified). A vendor extension key under
`paths`, such as `x-codegen-contextRoot`, is no path, so it is neither counted
nor classified; [`test/path-metrics.tsv`](../../test/path-metrics.tsv)
pins it in both builds.

### Component reference counts

`metrics.count.origcmprefs` maps each component schema, by its canonical
name, to the number of times a reference to it is used in the resolved
spec, and `metrics.count.cmp` is the number of names it holds. A reference
is a `$ref`, and its label is the pointer it holds
(`#/components/schemas/Pet`). Only labels under `/components/schemas/` or
`/definitions/` count here, and labels that share a canonical name add
together. The count is `countRefs` in
[`ts/src/refcount.ts`](../../ts/src/refcount.ts):

- The resolved spec is the spec with every `$ref` replaced by the schema it
  names. A reference counts once per use in it: once where it is written,
  and once more for each use of a reference whose schema holds it, at any
  depth.
- A `$ref` chain resolves to its first label. A use of a schema that is
  only a `$ref` to another counts for that first label alone, and each
  later link in the chain counts only where it is written.
- A reference cycle is cut where a depth-first walk from the root of the
  spec, taking references in the code-point order of their labels, meets a
  reference to a schema it is still expanding.
- A count stops at 1,000,000,000, and so does a sum of counts that share a
  name.

A schema's method rate is its count divided by `metrics.count.method`, the
number of operations across all paths, and its path rate is its count
divided by `metrics.count.path`, the number of paths. A schema is
infrequent when its method rate is below 0.21 or its path rate is below
0.41: either comparison is enough, and both are strict. The guide reads the
rates twice:

- An operation's candidate schemas come from its `200` and `201`
  responses, each either the response schema or its array items, or for
  an envelope the record it carries (see [Response
  envelopes](#response-envelopes)). A read (`GET`, `QUERY`, `HEAD` or
  `OPTIONS`) with neither takes its `202` schema as the candidate when
  another operation answers with the same record in a `200` or `201`, both
  read through their envelopes. The rows of
  [`test/naming-schemas.tsv`](../../test/naming-schemas.tsv) pin it in
  both builds. When there are two, a frequent one drops out unless a literal segment of
  the operation's own path names it.
- When the schema chosen for an operation has a name that differs from the
  entity name the path gives, and does not begin with it, the schema names
  the entity if it is infrequent and the operation's route does not take
  its own name from it (see [Shared schemas](#shared-schemas)), or if its
  name is a literal segment of some path in the spec. Otherwise the path's
  name wins.

Neither reading reaches a parameter rename. The trailing parameter of an
item path is renamed to `id` from the path alone, whatever schema the
operation answers with; the `guide-trailing-key` case in
[`ts/test/apidef.test.ts`](../../ts/test/apidef.test.ts) pins it.

The rows of [`test/ref-count.tsv`](../../test/ref-count.tsv) pin the
counts in both builds. In the `alias-chain` row, the paths `/a`, `/b`, and
`/c` answer with `A`, `B`, and `C`, where `A` is a `$ref` to `B` and `B` a
`$ref` to `C`. The counts are 1, 2, and 2; replacing each link in turn with
the schema it names would give 1, 3, and 5.

### Parameter renames

`rename.param` maps a path parameter's name in the specification to its name
in the model. The guide decides each path's renames from where the parameter
sits in the path, then gives each parameter of an entity one name across the
entity's paths:

- A parameter that keys the entity itself, such as the trailing parameter
  under the entity's own segment, is renamed to `id`.
- A trailing parameter of a path whose `GET` answers a page of records keys
  no record, on any route of that path. The read is the entity's `list`,
  filtered by the parameter, which keeps its own name in snake case:
  `/press-releases/{currency}` answering `{ "count": 2, "data": [...] }` takes
  `currency`. A page is a list of records, or one list of them beside nothing
  but status, paging and the page's own metadata, and the list unwraps it
  (`` `body.data` ``). A list of scalars, a list that may be null, and a list
  beside an `id` or other data of the response's own are not pages, so those
  routes stay loads. So does a route answering a component that another route
  answers with as the records of a page: `/teams/{team_id}` answering the
  `Team` that `/teams` lists is a load, though a `Team` holds only its list of
  members.
- A trailing parameter keys no record either when the path's `GET` answers a
  map of records, or when a literal `random` segment comes before it. A map
  is an object with no properties of its own whose `additionalProperties` is
  a record, such as `/v1/data_catalogue/{currency}` answering catalogue
  entries under indicator slugs. `/random/category/{category}` answers one
  record chosen at random from a category. The route stays a `load`, and the
  parameter keeps its own name in snake case, so it adds no `id` field. An
  entity whose record declares an identity, such as a numeric `id`, keeps
  that identity; the route is just not keyed by it. A map of scalars is not
  a map of records, so `/labels/{lang}` answering strings still renames
  `{lang}` to `id`.
- On a path with no `PUT`, `PATCH`, `DELETE` or `POST`, a trailing parameter
  keys no record either when it names a value that many records share, or
  follows a lookup verb, and the route stays a `load` as a random one does.
  A shared value is a parameter whose name, in snake case and without a
  `_name` suffix, is `category`, `tag`, `type`, `group`, `genre` or `kind`,
  singular or plural: `/joke/{category}`, `/cat/{tag}` and
  `/emoji/{group-name}`. A path whose entity or last segment names that
  value is a collection of it, so `/categories/{category}` still renames
  `{category}` to `id`. A lookup verb is a segment just before the parameter
  whose first word is `find`, `search` or `lookup`, as in
  `/api/find/{name}`, and a parameter after one whose name ends in `id` is
  still a key: `/members/lookup/{member_id}`, named `member` for the noun
  before the verb, renames `{member_id}` to `id`. Any other name is a key,
  so `/pokemon/{name}` renames `{name}` to `id`.
- A parameter that keys a parent may be renamed after the parent's segment,
  as `<parent>_id`. A parameter whose own name, in snake case, is `name` or
  ends in `_name`, such as `project_name` or `projectName`, is never renamed
  this way.
- A parameter before the last segment, on an entity named for the segment
  before it and the last one, keys the parent: `{id}` in
  `/owners/{id}/pets` on `owner_pet` becomes `owner_id`, and
  the entity has no key of its own there. A parent segment spelt `id`, as in
  `/id/{id}/info`, keeps the parameter `id`.
- A parameter at the same place in several paths of one entity, with the same
  segments before it, takes one name in all of them when they disagree: its
  own name, in snake case. When one of those paths renames it to `id`, each
  path keeps the name it gave. A path also keeps its name for the parameter
  where the agreed name is another parameter's name on that path.
- Placeholders spelt differently at that place, such as `{slug}` and
  `{project_id}`, are different parameters and keep their own names. One
  route can take a slug where another takes a numeric identifier, so one name
  for both would send the wrong value to one of them.
- A placeholder that shares its path element with other text, such as
  `{threadId}` in `{threadId}.json`, leaves the element a literal. It takes the
  name a rename gives it, or else its own name in snake case (`thread_id`),
  and the model spells it with that name inside the literal, where an SDK
  fills it.

A parameter renamed to `id` still names the field the record keeps its key
in. When an entity's item paths take that one parameter alone, under one
name, and the records they return carry a scalar field of that name, the
model's `id` descriptor reads the key from that field: `/devices/{slug}`
answering `{ "slug": "pixel-8", ... }` gives `id: { field: slug, name: id }`,
and the entity gains no `id` field of its own. The call still passes `id`, and
the request still fills `{slug}`. A record carrying an unrelated `id` beside
the slug keeps it as an ordinary field.

The records read are the ones the item paths return, through the envelope
the operation unwraps: the loads' records where a load declares one, else
those of the updates, else every record the entity answers with. A field
only a listed record carries, or one inside an object the record holds, such
as `team.abbr`, is not the key.

A record that carries no such field and no `id` is keyed by the one
identifier it declares among `_id`, `<entity>_id` and `<entity>Id`, when the
item paths' parameter is an identifier itself: `id`, or a name ending in
`_id`, `-id`, `Id` or `ID`. `/boxes/{boxId}` answering
`{ "_id": "5a0c...", ... }` gives `id: { field: _id, name: id }`, and the
field keeps its underscore, `_id`, though other field names lose a leading
underscore. A record declaring two of them, or a path whose parameter is not
an identifier, such as `/cats/{tag}`, keeps `id`. The rows of
[`test/single-identity.tsv`](../../test/single-identity.tsv) pin these
rules in both builds.

`isNameParam` and `entityParamNames` in
[`ts/src/guide/heuristic01.ts`](../../ts/src/guide/heuristic01.ts) are the
last two rules. The rows of [`test/name-param.tsv`](../../test/name-param.tsv)
and [`test/entity-param-names.tsv`](../../test/entity-param-names.tsv)
pin them in both builds, and the `guide-param-names` tests in
[`ts/test/apidef.test.ts`](../../ts/test/apidef.test.ts) and
[`go/apidef_test.go`](../../go/apidef_test.go) pin the outcome for the whole
spec on [`ts/test/def/param-names-def.json`](../../ts/test/def/param-names-def.json).
`answersPage` in [`ts/src/utility.ts`](../../ts/src/utility.ts) is the page
test, pinned by [`test/answers-page.tsv`](../../test/answers-page.tsv),
and the `guide-page-param` tests pin the page, parent and `_id` rules on
[`ts/test/def/page-param-def.json`](../../ts/test/def/page-param-def.json).

### Query, header, and cookie names

A query, header, or cookie argument keeps the name its parameter declares, so
a caller passes `include_sources`, `pageSize`, or `X-Request-Id` as the API
documents it. `rename.query`, `rename.header`, and `rename.cookie` give one
another name, keyed by the declared name:

```aontu
guide: entity: item: path: "/boxes/{box_id}/items": rename: {
  query: { include_sources: include_source }
  header: { "X-Request-Id": request_id }
}
```

The request still sends the declared name. A key may also be the declared
name with its brackets and dots read as underscores, as `metric_in` for
`metric[in]`, or that name in snake case and singular, as `include_source`,
the name such an argument had before 11.0.0. Where two keys match, the
declared name wins. A rename reaches only the arguments of its own
location: a `rename.header` entry leaves a query argument of the same name
as it is. The rows of [`test/rename-target.tsv`](../../test/rename-target.tsv)
pin the lookup in both builds, and those of
[`test/resolve-args.tsv`](../../test/resolve-args.tsv) the names it gives.

### Response envelopes

An envelope is a component schema that wraps one record. When a `200` or
`201` response schema is an envelope, the component of the record it
carries is the operation's candidate schema in its place. For one
operation, `envelopeItemRef` in [`ts/src/utility.ts`](../../ts/src/utility.ts)
returns that component when all of these hold:

- The schema has exactly one structured property: an array of records when
  the operation is `list`, and a single record for any other operation.
- The schema declares no `id`.
- Beside a single record the schema holds nothing else. Beside an array it
  holds only paging properties, counts and the page's own metadata: the
  names in `ENVELOPE_PAGING_PROPS`, names that end in `count`, such as Lob's
  `scanned_count`, but not in `account` or `discount`, and the names in
  `PAGE_META_PROPS`, compared without case, `_`, or `-`.
- The record is an object schema (it has `properties` or `allOf`, or its
  type is `object`) with a component reference.

Whether a component is an envelope is decided once for the whole spec,
before any entity is named:

- An operation reads its result from its `200` response, from its `201`
  when it has no `200`, or from its `202` when it has neither, such as the
  job each of Mux's robots queues; `transform.res` unwraps that same
  response. It unwraps a component only there. The entity's fields come
  from that answer too, from the record `transform.res` reads in it, so a
  create that answers only `201` gives the fields the server adds, as a
  `200` would give them.
- A component is an envelope only when every operation that answers with it
  in a `200` or `201` response unwraps it. A `202` does not count: it says
  the service accepted the work, and its body may describe the work rather
  than the resource. It names an entity only for a read whose `202` record
  another operation answers with in a `200` or `201` (see
  [Component reference counts](#component-reference-counts)).
- A component is not an envelope when another envelope carries the same
  record. The exception is one page and one single-item envelope where a
  route answering with the item lies at or beneath a route answering with
  the page, with parameter names ignored. Those are one resource's list and
  its item, and both stay envelopes.

The rows of
[`test/envelope-item-ref.tsv`](../../test/envelope-item-ref.tsv) pin
`envelopeItemRef` in both builds, and the `guide-envelope` tests in
[`ts/test/apidef.test.ts`](../../ts/test/apidef.test.ts) and
[`go/apidef_test.go`](../../go/apidef_test.go) pin the decision for the
whole spec on [`ts/test/def/envelope-def.json`](../../ts/test/def/envelope-def.json).

A response schema composed with `allOf` declares no `properties` of its own,
so `transform.res` reads the properties of its members together, the first
declaration of a name winning. It unwraps such a schema only when the first
three of the preceding rules hold, because most composed schemas are records,
and the one nested object of a record is its data. A composed page is the
exception, and reads its one array of records as a plain page does (see
below): it holds no data of its own, or no `id` and a property that says where
it is in the paging. Lob's address list, `allOf[list, { data: [address] }]`,
reads `body.data`. The entity's fields then come from the records the envelope
holds, and a `oneOf` of two address objects gives the fields of each (see
[What an answer gives the
entity](./model.md#what-an-answer-gives-the-entity)). The rows of
[`test/composed-envelope-prop.tsv`](../../test/composed-envelope-prop.tsv) and
[`test/merged-properties.tsv`](../../test/merged-properties.tsv) pin the rule
in both builds, and the `guide-allof-envelope` tests pin it for the whole spec
on
[`ts/test/def/allof-envelope-def.json`](../../ts/test/def/allof-envelope-def.json).

A single-item operation unwraps its response's one nested object only when
nothing but status or paging properties sits beside it, such as `success`,
`status` or `request_id`, or the item's own metadata: an object named in
`ITEM_META_PROPS` (`meta`, `metadata`, `links`, `info` or `jsonapi`) is not a
second candidate beside a single item, as it is not beside a page's records, so
`{ data, meta }` loads `body.data`, and so does a Disney character's
`{ info: { count }, data }`. Paging metadata, such as `pagination` or
`page_info`, makes the response a page, so a create that answers GitHub's
attestations by digest beside their `page_info` reads it whole. An `id`, or
any other data, beside the object makes the schema the record itself: Lob's
link carries an `id`, a `title` and one `metadata` object, and a load of it
returns the link, not the metadata. What the schema inherits through `allOf`
sits beside the object too: an Azure resource declares its own `properties`
and takes its `id`, `name` and `type` from the component it extends, so it is
read whole. A list under a metadata name is records,
and beside a single item it is a second candidate. A list is not held to
this rule, since its records are what a caller asks for.
The added rows of
[`test/envelope-prop.tsv`](../../test/envelope-prop.tsv) pin it in both
builds.

A list of errors, messages or warnings describes the request, so it is no
candidate beside the record. A read of one Square bank account answers
`{ bank_account, errors }` and loads `body.bank_account`, and one of a city
that answers `{ data, errors }` loads `body.data`. Nor is a list of errors or
warnings the records of a page that holds another object or list, and an
object named `error` or `errors` is never the item, so a heartbeat of
`{ error, status, timestamp }` is read whole. An answer whose one list is
`errors`, such as the errors of a file of code owners, lists them.

More words describe the request beside a record under a wrapper's own name:
`data`, `result`, `results`, `response`, `body` or `payload`. They are the
names in `REQUEST_PROPS`, such as `status_code`, `return_message` or
`error_description`, compared as the paging names are, so an order that
answers `{ return_code, return_message, result }` loads `body.result`. Beside
`data` alone, the values of the request that some APIs repeat describe it too:
`action`, `operation`, `resource`, `result` and `service`. Any other value
keeps the answer whole, so a session that answers `{ status_code, token, data }`
keeps its `token`.

JSON:API sends the resources that a record refers to in a list named
`included`, and the Twitter API sends them in an object named `includes`.
Beside `data` neither is the record or a page of records, so
`{ data, included, links }`, the answer that App Store Connect gives for one
record, loads `body.data`, as its list reads `body.data`. A caller who asks
for related resources reads them with a `body` transform in the entry guide.

A structured property is one that can hold a record: an object, an array, a
reference, or a composition that could be one. A scalar is data however the
definition writes it. An `allOf` of one scalar and members that only describe
it reads as that scalar, as its field does (see
[`ModelField`](./model.md#modelfield)), and a `oneOf` or `anyOf` whose
branches are all scalars or `null` reads as a scalar too. So a record that
holds an `id` written as `allOf[$ref Id, { description }]` beside a `status`
loads as the record, and a page whose records sit beside such a value unwraps
them as it would beside a plain string. The same reading decides whether a
property named after the entity wraps a response or a request body.
`isEntityWrapperProp` in [`ts/src/utility.ts`](../../ts/src/utility.ts) is the
rule. The rows of
[`test/entity-wrapper-prop.tsv`](../../test/entity-wrapper-prop.tsv) and
[`test/envelope-prop.tsv`](../../test/envelope-prop.tsv) pin it in both
builds, and the `guide-composed-scalar` tests pin it for the whole spec on
[`ts/test/def/composed-scalar-def.json`](../../ts/test/def/composed-scalar-def.json).

An array is a list however the definition writes it. An `allOf` of one array
and members that state no type of their own is that array: AWS writes each
list it answers as `allOf[$ref ThingAttributeList, { description }]`. So is a
`oneOf` or `anyOf` of arrays, beside any `null`, as FastAPI writes an optional
list, and so is an array whose type list names `null`. An operation that
answers one is a `list`, and its records' fields come from the items, of each
array where there are several. An array of any object, as in FastAPI's
`List[Structure] | List[dict]`, adds nothing beside another.

A described list makes the answer a list only where it is the answer's one
list, holds records, and stands beside no value of the answer's own. So a job
that answers its state beside its steps, a folder that answers its `folders`
and its `documents`, and a page of ids stay a `load`, which keeps the whole
answer. Two readings keep to a plain `type: array`. An object that states
`items` is no list, since some definitions write one user that way. And the
steps that name entities take no name from the records of a described list. The
rows of
[`test/list-body.tsv`](../../test/list-body.tsv) pin these readings in both
builds.

A list reads past the page's own metadata. Beside an array of records, an
object named in `PAGE_META_PROPS` (`meta`, `metadata`, `pagination`,
`paging`, `page_info` or `links`) describes the page and is not a second
candidate, so `{ results, metadata }` reads `body.results`. A list under one
of those names is still records, and a list of strings is not records, so a
feed that holds a list of links beside its `_links` stays unread. Nor is a
list whose items are a `oneOf` of strings and nulls: a composition holds
records only when one of its branches is an object. The one array of a page
whose items the definition leaves open, as OpenAQ writes
`results: { type: array, items: {} }`, is read as records. The rows of
[`test/envelope-prop.tsv`](../../test/envelope-prop.tsv) pin it in both
builds.

A list whose items each hold nothing but the record, under the entity's
name, reads the record from each item. Maxio wraps every record under the
name of its type, so its customer list answers an array of objects that each
hold one `customer`. `transform.res` is then a struct transform rather than a
path, ``["`$EACH`", "body", { "`$MERGE`": "`.customer`" }]``, and the
entity's fields come from the record under that name. An item that holds
anything beside the record, such as an invoice beside its `links`, is read
whole, and so is an item that is the entity's own component. The base guide
writes the transform as a default, so the entry guide can replace it with a
path. `itemEnvelopeKey` in [`ts/src/utility.ts`](../../ts/src/utility.ts) is
the rule, and the `guide-item-envelope` tests pin it in both builds on
[`ts/test/def/item-envelope-def.json`](../../ts/test/def/item-envelope-def.json).

A page that holds no data of its own reads its one array of records past the
other structured properties beside it. When every scalar beside the records is
a status, paging or count property, the list reads the one array of records,
past a list of scalars, such as Mux's `timeframe`, and past an object, such as
the `filter` Novu echoes beside its notifications, the `filters` of a FastAPI
page, Neon's branch `annotations` or Novu's `global` preferences beside the
workflows. A scalar of its own makes the response a record that holds a list,
such as a combined status whose `state` sits beside its `statuses`, so the
route is a `load` that reads it whole. A page that says where it is in the
paging is the exception: beside a property named in `PAGE_POSITION_PROPS`,
such as `page`, `next_cursor` or `has_more`, the one array of records is read
past scalars of its own too, so a timeline that answers `{ node, total, page,
pages, results, license, sampled, cap }` lists `body.results`. A count, a
total, a page size or a `url` is not a position, so a combined status that
counts its statuses still reads whole. A page composed with `allOf` follows
the same rules where it holds no `id`: Neon's branch list, `allOf[branches,
annotations, pagination]`, holds no data of its own, and the tracks of an
album in Spotify, `allOf[paging, { items }]`, hold a `next` beside the `href`
they were asked for with. What OData adds to an answer is neither the answer's
data nor a second candidate, so in Microsoft Graph `allOf[{ @odata.count,
@odata.nextLink }, { value }]` lists `body.value`. The rows of
[`test/envelope-prop.tsv`](../../test/envelope-prop.tsv) and
[`test/composed-envelope-prop.tsv`](../../test/composed-envelope-prop.tsv) and
the `guide-page-side` tests pin it in both builds, on
[`ts/test/def/page-side-def.json`](../../ts/test/def/page-side-def.json).

A list that reads its records from a page also names, in `transform.page`,
where the page keeps its metadata, so a generated SDK can read the total and
fetch the page after. Where a page names no next one, its number of `pages`,
or its total and the `size` of a page, still says whether one follows.
Each role is a body path, written only when the page holds it:

| role | names, preferred first |
|---|---|
| `total` | `total`, `total_count`, `total_results`, `total_items`, `total_hits`, `total_elements`, `total_entries`, `total_records`, `total_record_count`, `total_row_count`, `total_rows`, `total_size`, `items_total`, `count` |
| `cursor` | `next_cursor`, `cursor`, `next_page_token`, `next_token`, `end_cursor`, `next_marker`, `next_continuation_token`, `continuation_token`, `continue`, `skip_token`, `page_token`, `marker` |
| `more` | `has_more`, `has_next`, `has_next_page`, `has_more_results`, `is_truncated` |
| `next` | `next`, `next_url`, `next_link`, `next_page_url`, `next_page_uri`, `next_page_link`, `next_page_api`, `next_href`, `next_uri`, `@odata.nextLink`, `odata.nextLink` |
| `pages` | `total_pages`, `page_count`, `last_page`, `num_pages`, `pages`, `pages_total`, `page_total` |
| `size` | `page_size`, `per_page`, `items_per_page`, `limit`, `results_per_page`, `page_len` |

A name matches in any case, with or without `_` or `-`, so `hasMore` is the
`more` flag. A role is a scalar beside the records, else one inside the page's
own metadata, one level down: `meta`, `links`, `page`, `range`, `pageInfo`,
`pageMeta`, `pageDetails`, or a name that ends in `metadata`, `pagination` or
`paging`, such as the `response_metadata` of Slack. A path keeps a dot that
a name holds, as in ``"`body.@odata.nextLink`"``. The `next` link may also be
an object that holds its URL under `href` or `url`, as `_links.next` does in
HAL; the role then names the object. A preferred name wins over a closer one,
so `meta.total` is the total beside a `count`. A `count` beside the records is
the total only when the response holds no data of its own there: GitHub's
clone traffic counts clones beside its `uniques`, not the entries it lists. A
page `{ data, next_cursor, has_more }` gives ``{ cursor: "`body.next_cursor`",
more: "`body.has_more`" }``. The base guide writes each role as a default of
its own, so the entry guide can correct one and keep the rest. `pageTransform`
in [`ts/src/utility.ts`](../../ts/src/utility.ts) is the rule, and the rows of
[`test/page-transform.tsv`](../../test/page-transform.tsv) and the
`guide-page-meta` tests pin it in both builds, on
[`ts/test/def/page-meta-def.json`](../../ts/test/def/page-meta-def.json).

`transform.page` also names the parameters that ask the operation for a page.
They are among its query parameters and the fields of its body. `param` holds
each under the part it takes, and only where the definition gives it another
name than that of the part:

| `param` | the parameter that takes | names, preferred first |
|---|---|---|
| `page` | the number of a page | `page`, `page_number`, `page_no`, `page_num`, `current_page`, `page[number]` |
| `limit` | how many records a page may hold | `limit`, `per_page`, `page_size`, `page[size]`, `page[limit]`, `max_results`, `max_items`, `items_per_page`, `results_per_page`, `page_limit`, `$top` |
| `cursor` | the cursor an answer gave | the name of the place that the `cursor` role has, less a leading `next`, else the one parameter whose name says it takes a cursor |

So a list that answers `nextPageToken` and declares `pageToken` and `pageSize`
gives `param: { cursor: "pageToken", limit: "pageSize" }`. A plain `size`,
`count`, `take`, `top`, `rows` or `max` is the `limit` only where it is a
number and the operation declares another parameter of its paging. `start: 0`
says that the first page is zero, as the default of the page's number does, or
its `minimum` where it declares no default. The entry guide corrects each by
name, as in `transform: page: param: cursor: "after"`. `pageParams` in
[`ts/src/utility.ts`](../../ts/src/utility.ts) is the rule, and the rows of
[`test/page-params.tsv`](../../test/page-params.tsv) pin it in both builds.

A property named after the entity unwraps a response only when the response is
not the component the entity is named from. That component is the record
itself: a container group that holds the `container` it runs loads as the
group, and a commit that holds its git data under `commit` loads as the
commit. The component is compared after its wrapper suffix is cleaned away, so
a `UserResponse` that names the entity `user` is still a wrapper, and a `user`
beside its `warnings` is read by name. A name in the API's own casing counts
where nothing but status, paging and metadata sits beside it, so `{ links,
stockOption }` loads `body.stockOption`, while a login that answers `{ User,
SessionInfo, AccessToken }` is read whole. A response composed with `allOf` is
read by name through its parts, such as Neon's project create, `allOf[project,
operations, branch, …]`, which reads `body.project`, while an entity's own
composed component stays the record whatever its parts are called. The
`guide-composed-part` tests pin both, on
[`ts/test/def/composed-part-def.json`](../../ts/test/def/composed-part-def.json).

A response that is the record of another entity, one a route named for that
entity reads, as `GET /tasks/{id}` reads `Task`, unwraps only a property it
requires. A write that starts a job answers with the job, and the account the
job will make is an optional property of it, absent when the answer is sent,
so `POST /accounts` reads the task whole. A release that always carries its
deployment still reads `body.deployment`, and a component that no route reads
as its own, such as a restart's result, is read by name as before. The
`def-routes` tests pin these in both builds, on
[`ts/test/def/other-record-def.json`](../../ts/test/def/other-record-def.json).

One record with an id of its own is the record too, so a place that answers `{
locationId, name, location }` is read whole, with its coordinates under
`location`. The id is `id`, or the entity's name and `id`. So is the answer of
a view, a `GET` that is an action of the entity, where it holds more than the
property: `/customers/{id}/balance` answering `{ balance, totalOrder, customer
}` loads the whole of it, since the plain route already reads the customer.
What only describes the answer, such as a `status` or a `duration`, does not
count.

One record is never a list. A property named after the entity that holds
values, as in `{ kind, metadata: ["1.2.3.4"] }`, is a field of the record, and
a create that answers `{ ips: [...], remaining_ips }` is read whole. A `GET`
whose answer lists the entity's records under its name is a `list`, unless its
route ends in a parameter.

A property that can also hold a scalar refers to a record and unwraps nothing.
A Stripe tax id holds its `customer` as an id, or as the whole customer where
the call asks for it, so `GET /v1/customers/{customer}/tax_ids/{id}` gives the
tax id. `mayBeScalar` in [`ts/src/utility.ts`](../../ts/src/utility.ts) is the
test, and the rows of [`test/may-be-scalar.tsv`](../../test/may-be-scalar.tsv)
pin it in both builds. A property that refers to the answer's own component
unwraps nothing either: a history item that extends its user holds the user's
`history`, a list of such items, and `PATCH /users/{user_id}/history/{id}`
answers with the item.

A list reads records, so an object named after the entity yields to the one
array of records beside it on a page that holds no data of its own, whether
the page is flat or composed with `allOf`. A random quote that answers with `{
episodes, quote, meta }` lists `body.episodes` rather than the quote, and a
competition's matches, `{ count, filters, competition, matches }`, list
`body.matches`, as do its teams when that page is composed from parts. That is
the whole boundary: an array named after the entity is still read by name, and
so is the object when the route ends in its name, as `/users/{id}/user-role`
does beside the courses assigned to the user, though a page of `/comments`
reads its records past an object named `comment`, or when the page carries a
scalar of its own beside the records, other than a status, paging or a count,
on a page that does not say where it is in the paging, or more than one array
of them. The `guide-list-records` tests pin these in both builds, on
[`ts/test/def/list-records-def.json`](../../ts/test/def/list-records-def.json).

A request body wraps the record under the entity's name only when that
property is structured and is all the body holds, so a create that sends a
`name` beside a `container`, or a `title` beside a `key`, sends its properties
as they are. The `guide-envelope` and `guide-wrapper-name` tests pin these in
both builds. A Swagger 2 `body` parameter is the request body these rules
read, as an OpenAPI 3 `requestBody` is, and
[`ts/test/swagger-twin.test.ts`](../../ts/test/swagger-twin.test.ts) builds
one definition written both ways.

A list reads first the array of records its body names for its entity,
before any of the preceding rules. An array matches when its name is the
entity's, singular or plural, so a page that holds `waiting_runs`, a
`schedule`, `dreams` and its `pagination` lists `body.dreams` for `dream`.
Else it matches when its name is the last words of the entity's name, the
longest such name first, so `skills` is the array of `agent_skill`. Else it
is the one array of the entity's own component, so an `items` array of
`AgentApp` records is the array of `agent_app`. An array of the response's
own component never matches, because it nests in the record rather than
listing it. A list that reads such an array is not reported for reading
beside data of the object it sits in, since the entity's name says which
array it lists, and it is still reported for each other array of records it
drops. `entityRecordList` in
[`ts/src/guide/heuristic01.ts`](../../ts/src/guide/heuristic01.ts) is the
rule.

Where the entity names none of several arrays, the route does. The array its
last word names comes first, so `/event/{event_key}/rankings` lists
`rankings` rather than the `extra_stats_info` beside it. On a page, the one
array with a usual name comes next, such as `results`, `items`, `records`,
`data`, `entries` or `values`, so a product search reads its `results` past
its `facets`. Then comes the array an earlier word names, back to the last
parameter, so `/search/videos/creative` lists `videos`. A word names an array
whose name ends in it too, so `transactions` names `investment_transactions`.
Where the route names none, the list skips errors and messages, and reads the
first of the rest by name. `routeRecordList` in
[`ts/src/guide/heuristic01.ts`](../../ts/src/guide/heuristic01.ts) is the
rule, and each choice among several arrays is reported.

A read that finds no array of records answers one record, so the guide calls
it a `load`, and the `why_op` it records ends in `one-record`. So does one
whose list would read one object, such as the `netWorth` that stands beside a
list of `links`. The body of the first is an object that holds no array named
for the entity, is no envelope and carries no item envelope. A workspace's
settings, or one view of its activity, load for that reason although their
paths end in no key. An array of values beside data of the object's own, such
as the features a settings record enables, is one of the record's fields and
not records to list, so such a body loads as well, unless a page position such
as `next_cursor` sits beside the array. The operation takes the key `load`, or
the method's lower-case name where the path holds a `load` already. A page of
names loads too: a name is no record, and a load gives a program the whole
answer to take the names from. So does a `POST` that reads, such as a search
that answers one object.

The entity's own record is such a body too, whatever lists it holds, so a
route that declares one record is a load even where the API answers it with
an array. A guide entry that switches the load off and declares a `GET` list
makes it a list again:

```jsonic
guide: entity: member: path: "/groups/{id}/members": op: {
  load: active: false
  list: method: GET
}
```

The rows of [`test/list-body.tsv`](../../test/list-body.tsv) and
[`test/holds-page.tsv`](../../test/holds-page.tsv) pin these in both builds,
the row `its-own-record-on-a-plural-route` among them, and the rulings
tests in [`ts/test/rulings.test.ts`](../../ts/test/rulings.test.ts) and
[`go/rulings_test.go`](../../go/rulings_test.go) pin them for the whole spec
on [`ts/test/def/list-answer-def.json`](../../ts/test/def/list-answer-def.json).

### Shared schemas

A route is one path and one method. Its resource is the name the path's
shape gives it, the name the guide would give the entity with no schema at
all, except that a write whose path ends in a singular literal is a verb
and names no resource. `pathResource` in
[`ts/src/guide/heuristic01.ts`](../../ts/src/guide/heuristic01.ts) returns
it, and the rows of
[`test/path-resource.tsv`](../../test/path-resource.tsv) pin it in both
builds.

Before any entity is named, the guide collects, for each response schema,
the routes whose `200` or `201` response is that schema, or an array of it,
or an envelope that carries it (see [Response envelopes](#response-envelopes)).
`sharedRoutes` then decides which of those routes take their own path's
name:

- A schema that declares an `id` property, directly or through `allOf` at
  any depth, is a record, and no route takes its own name from it.
- A route is a view, and does not count, when a shorter path made of its
  leading segments names another resource that answers with the same
  schema: `/pages/builds/latest` beneath `/pages/builds`.
- Two routes whose paths end in a parameter are aliases when their paths
  agree up to the resource's segment, with every parameter compared as the
  same, and have the same parameter names. Their resources count as one
  resource, and neither takes its own name.
- The schema is shared when two or more resources remain. Each remaining
  route of a shared schema takes its own name, except where two of those
  routes would take one name for two different schemas, or for one
  operation through two paths with the same parameter names. No route
  takes that name.

The literal-segment rule still comes first: when the schema's name is a
literal segment of some path in the spec, the schema names the entity even
for a route that would take its own name.

The rows of [`test/shared-routes.tsv`](../../test/shared-routes.tsv)
pin `sharedRoutes` in both builds, one row for each clause, and the
`guide-sharing` tests in [`ts/test/apidef.test.ts`](../../ts/test/apidef.test.ts)
and [`go/apidef_test.go`](../../go/apidef_test.go) pin the decision for the
whole spec on [`ts/test/def/sharing-def.json`](../../ts/test/def/sharing-def.json).

### Collection paths

Once every method is classified, a collection path `/X` that sits on one
entity moves to the entity that owns a route beneath it, so the list and
create operations join the entity that loads the record. A version prefix
counts as part of `/X`, and a trailing slash is ignored. The owner is the
first of these:

- An item route, `/X/{id}` or a composite key such as `/X/{owner}/{repo}`,
  that answers with the same record as the collection. When the item route
  sits on more than one entity, as when a tag names its delete and the record
  names its read, the collection joins the read.
- The nearest item route, whatever record it answers with, since a list
  often holds a summary of the record its item returns. Among routes equally
  near, the entity whose name sorts first by code point wins.
- With no item route at all, a deeper route, such as the verb
  `/X/{id}/refresh` or the sub-collection `/X/{id}/accounts`, that answers
  with the same record. A token refresh that returns the token joins the
  token list, and the accounts of a plan, which are purchases, leave the plan
  list where it is.

One entity's share of a collection path stays where it is, though the path
has an owner, when it only writes and answers with a record of its own
unlike the record the owner's item route answers with. Both records are read
from a `200` or `201`, since a `202` may describe the queued work. Both
declare an `id`, directly or through `allOf` at any depth, and no more than
half of the share's properties are properties of the item's. A share that
reads, such as a list, always joins, however far its records are summarised:
LINK Mobility's domain list, whose records carry `spf_status` and
`dkim_status`, joins the domain details that carry `spf` and `dkim`.
GitLab's runner registration, `{id, token, token_expires_at}`, stays apart
from a runner's details, while a create that answers with the item's fields
under another name joins, and so does a create that only queues a job.
`distinctShare` and `distinctRecord` in
[`ts/src/guide/heuristic01.ts`](../../ts/src/guide/heuristic01.ts) are the
comparison, and the rows of
[`test/distinct-share.tsv`](../../test/distinct-share.tsv) and
[`test/distinct-record.tsv`](../../test/distinct-record.tsv) pin them in
both builds.

The owner's entity takes the name of a share's entity when the share's
entity is named after the record the share answers with, the owner's name
is that name followed by more words, and the owner holds nothing but the
item route and other routes beneath `/X`, none of which reads. Roadie's
`PUT /api/catalog/roadie-entities/sets/{setId}` answers with an
`EntitySetPushResponse` and names `entity_set_push`. The set list, named
`entity_set` after its `EntitySet` records, keeps its name; the push joins
it. An owner that reads keeps its name, since a load names the record
it returns: GitLab's runners join `ci_runner_detail`.

A method named only from its tag joins the entity a read of its own path
resolved to, when the read carries the same tag. The read is the path's
`GET`, else its `QUERY`, `PUT` or `PATCH`. GitHub's
`DELETE /repos/{owner}/{repo}/labels/{name}` joins `label`, the entity of
the `GET` on that path, rather than staying with the other routes of the
`issues` tag. The read keeps what it found on the path, actions included:
a tag-only `PATCH` on a path whose `GET` is a view of its parent joins the
parent under the same action. A tag names a route only when it names the
path's own noun, or an earlier literal where the route is a leaf selector
or a view beneath that literal's own key, or the path has no usable literal; a
tag foreign to the path yields to the path's noun, a literal naming an
identifier (`ids`, `contentIds`) keys rather than names, a trailing module
word (`GadgetsApi`) is dropped, and a trailing verb, or the verb after a
custom method's colon, names the noun before it whatever it answers with
and whatever tag the route carries, and becomes an action, unless the
path's first version segment comes first, as in `/api/v3/search`, where the
verb names the route; a later version segment, as in
`/api/v4/packages/conan/v1/ping`, is skipped. Nor does it become one where
the path is the collection of an item route keyed beneath
it, as `/api/upload` is beside `/api/upload/{upload_id}`: there the verb
names the entity and no action. A literal opening with a verb word is a verb on the
nearest resource up the path, a plural collection of its own between the
key and the verb or else the key's resource, and the action is named for
the literals after that resource, the verb in its own spelling. A literal
of fewer than three letters names nothing: the route is named for the
component it answers with, else by the noun of its key, else as a route
with no literal is, else by the literal as written, which only a single
letter pads to three. A route with no literal, and a read whose literal is
a lone verb word or a generic word (`history`, `list`, `results`), is
named for the component it answers with first. A literal written as one
word takes the word breaks a tag, an operation id or
a component name spells for the same letters. A leading word run that more
than half of the components share is a namespace and names nothing. A
component name that ends in a literal of its path keeps only the words the
path's literals and parameter names show, and that every other route with
the same parameters answering with it shows too. A `$ref` into a
component, such as `#/components/schemas/Garden/properties/totals`, names
nothing, and the route is named from its path as for an inline schema. A
response is read under any JSON media type, then `*/*` unless it declares
binary content, and a `2XX` code answers for the codes a definition does
not name. A command neither its body nor its response names is named for
its operation id's object. A sub-path read and written with one component
is a resource of its own, read whole; a `PUT` or `PATCH` to a singular
literal right after an item key, whose body declares no `id`, updates the
item. A relationships route is an action on the resource before it, a
`POST` answered by an empty `202` creates what its results route reads,
and a read of a singular literal before an identifier key named for
another noun views that noun's item.
A `GET` beneath an item key that answers no record of its own, an object
without an `id` or an array of scalars, with every literal after the key
singular, joins the nearest resource up the path as a `load` action named
for those literals. An object that holds a record under the name the route
ends in answers that record: `/users/{id}/user-role` reads its `user_role`. The record an item route answers with names the item and
its collection, unless its name wraps the literal's, as does a response
component that holds the literal's words; a record several collections
share names them all, and each collection's literal becomes its action, so
`$action` selects the path. A record declares an id through an `id` field
or the field its item route's key names, and is read through an envelope
that carries one record beside its metadata; a read on a literal right
after a collection, answering that collection's record, is a variant of its
list. A placeholder fused to a literal, a
placeholder-only part and a query string are read as a parameter, a
parameter, and nothing, except a dotted `method=` in the query string,
which names the object before its verb and takes the verb as the action.
A verb after a run of keys acts on the item the keys address. A `details`,
`detail` or `info` read beneath an item key, and a binary download beneath
one, is a `load` of the item with an action; a part of a singleton with no
key, read, written and deleted with no schema, is an action of the
singleton. Paths of one operation that would share a selector take the
literals that set them apart as actions, all but the plainest, and a
deprecated route gives way to a current one, as
[Deprecated twins](#deprecated-twins) describes.
A `POST` whose literal opens with a read verb and that answers a collection
is the `list`, with the body as its filter. A `POST` to a singular literal
that names no component, with no item route it could be a verb on and none
beneath it, is a command named for its body component, read under any
media type and through a `oneOf`; a `GET` on a command's path is the
command's load.

An item route can take its collection's entity before the move. A method
on `/X/{id}` named only from its tag takes the entity of `/X` when all of
these hold:

- No method on `/X/{id}` answers with a body.
- The tag names another resource: some route whose path names that
  resource answers with a component that declares an `id`, directly or
  through `allOf` at any depth.
- The entity of `/X` is named after the record `/X` answers with, and that
  record's name is the one the last segment of `/X` gives.

GitHub's `/user/repository_invitations/{invitation_id}` answers `204` to
its accept and decline, and its `repos` tag names the repositories. The
item route joins `repository_invitation`, the entity of its list, rather
than the list joining `repo`.

A method named only from a tag that names no such resource takes the name
the last segment of `/X` gives instead, when the item routes the tag names
would share a selector. That holds when the tag gathers item routes that
answer with no body from two collections whose item routes take the same
parameters, or from two collections that both have a `GET` of their own.
The tag's name comes first when a route outside `/X` takes that name,
whether it sorts before the item route or after it. A segment that gives the
tag's own name is the exception: the routes the tag names take that name
already, so they leave it to the item route, and a route outside `/X` that
takes it otherwise numbers the item route rather than doubling the name.
The SMS Works tags `/message/send` and `/messages/{messageid}` `Messages`,
so the message reads join `message` beside the send, and a second
collection whose segment gives `message` takes `message2`. When a route outside
`/X` takes the tag's name as well, the item route takes the stored form of
the tag's name followed by the lowest number from 2 that no such route
takes. Names compare in the form they are stored in. A name of one
character is padded to three, one that starts with a digit takes an `n`
first, and one longer than 67 characters is cut back to its leading words,
each numbered when another entity already has that form: `dnt` counts for
`d`, `g` counts for `gnt`, and an entity named `ent` counts for `e`. A name
of two characters is stored as written, so `ef` and `efn` are two names.
The number follows the cut, so a long tag's item routes keep theirs: the
`WellKnownDiscoveryEndpointsForAgentsAndModelContextProtocolToolsRegistry`
tag's name is cut to
`well_known_discovery_endpoints_for_agents_and_model_context`, which
`/aaa/well_known_discovery_endpoints_for_agents_and_model_context` takes,
so `/lt/abc/{id}` and `/lt/v2/abc/{id}` take that name followed by `2` and
`3`.
A route under `/X` belongs to it when it has no parameter or its first
parameter follows `/X`. A route under a collection nested in `/X`, whose
first parameter follows more literal segments, as in `/X/v2/nest/{id}`,
counts as outside `/X`.
An item route that this rule names counts only once it is named, so of two
tags' item routes that it names from collections ending in the same
segment, or whose names meet only in their stored forms, the one later in
path order takes its tag's name: with `/aaa/ghn/{id}` named `ghn` first,
`/well-known/gh/{id}` takes `well_known_gh`, while `/well-known/ij/{id}`
takes `ijn` before `/zzz/ijn/{id}` of the `Aaa` tag, which takes `aaa_ijn`.
A verb on such an item route, as `/X/{id}/merge` is, counts as taking the
segment's name, and joins the item route's entity even where its number
takes that name past 67 characters.
With `/aaa/qq` named `qq`, `/well-known/qq/{id}` takes `well_known_qq` and
the later `/well-known/v2/qq/{id}` of the same tag takes `well_known_qq2`.
With `/aaa/rr` named `rr`, `/well-known/rr/{id}` takes `well_known_rr2`,
since the later `/zzz/well_known_rr/{id}` is named `well_known_rr`.
With `/aaa/nest` named `nest`, `/well-known/nest/v2/nest/{id}` sorts before
`/well-known/nest/{id}` and takes `well_known_nest`, so the outer one takes
`well_known_nest2`.
Apicurio Registry tags
`/well-known/agents/{groupId}/{artifactId}`,
`/well-known/mcp-tools/{groupId}/{artifactId}` and
`/well-known/schemas/{schemaType}/{version}` `WellKnown`, none of them
answers with a body, and the first two take the same parameters. They take
`well_known_agent`, since `/well-known/agent.json` names `agent`, then
`mcp_tool` and `schema`, and each search joins its item route's entity in
the move. Its `/ids/contentIds/{contentId}` and `/ids/globalIds/{globalId}`
take different parameters and have no `GET` on their collections, so they
stay on `artifact`, the entity their `Artifacts` tag names. The
`guide-well-known` tests in [`ts/test/apidef.test.ts`](../../ts/test/apidef.test.ts)
and [`go/apidef_test.go`](../../go/apidef_test.go) pin each of these cases on
[`ts/test/def/well-known-def.json`](../../ts/test/def/well-known-def.json).

The record a route answers with is the component of its response, of the
items of an array response, or of the record its envelope carries (see
[Response envelopes](#response-envelopes)). A component measured as a record
for naming stays one, so a team that holds only its members is still a team.
The operations on a collection path join one owner even when they sit on
different entities, chosen by the record of the first operation in the order
methods are considered, a read before a write, so a list and its create stay
together. The `guide-collection-owner`
tests in [`ts/test/apidef.test.ts`](../../ts/test/apidef.test.ts) and
[`go/apidef_test.go`](../../go/apidef_test.go) pin the order on
[`ts/test/def/collection-owner-def.json`](../../ts/test/def/collection-owner-def.json),
and the `guide-item-record` tests pin the two exceptions and the read
answered only by a `202` on
[`ts/test/def/item-record-def.json`](../../ts/test/def/item-record-def.json).

The move is part of the heuristic: it shapes the base guide and is not made
again on the unified guide, so a path that `guide.aontu` assigns to an
entity stays on that entity. An entity the move leaves with no path is
removed from the base guide, and the entity count drops with it: it names
nothing `guide.aontu` could switch back on, so there is no classification to
emit with `active: false`.

To keep a collection apart from its items, declare its path on the entity
it belongs to, and switch the path off where the move put it:

```jsonic
guide: entity: api_key: path: "/keys": op: {
  create: method: "POST"
  list: method: "GET"
}
guide: entity: key: path: "/keys": active: false
```

The `guide-collection-merge` tests in
[`ts/test/apidef.test.ts`](../../ts/test/apidef.test.ts) and
[`go/apidef_test.go`](../../go/apidef_test.go) pin the move on
[`ts/test/def/collection-merge-def.json`](../../ts/test/def/collection-merge-def.json),
and the `guide-collection-merge-overlay` tests pin this correction.

### Command routes

After the collection move and the merge of names that fold together, an
entity whose one route only writes (`create`, `update`, `patch` or
`remove`), to a literal right beneath a route another active entity holds,
is a command on that entity. The route moves there, and the literal,
snake-cased as written, becomes its action unless the route carries one
already. The moved route takes the renames of its parent route, whose
parameters it shares. The owner is the entity that reads the parent route,
else the first by code point.

The route stays where it is when its last element holds a placeholder,
when it has no parent route, or when an entity that is no such command
also holds it, as a `GET` beside the write does. Commands that share one
route move together, and a command beneath another moves where that one
went. An entity the move empties is removed, as the collection move
removes one, and the base guide records the action's reason as
`command` with the entity the route left:

```jsonic
guide: entity: doc: path: "/api/doc/mdconvert": {  # ent=doc;...
  action: "mdconvert": {}  # ent;doc;command;mdconvert
  op: create: method: *POST
}
```

To keep a command an entity of its own, declare its route on that entity,
then switch the path off on the owner. `mergeCommandEntities` in
[`ts/src/transform/entity.ts`](../../ts/src/transform/entity.ts) is the
move, the `command-merge` tests in
[`ts/test/fold-merge.test.ts`](../../ts/test/fold-merge.test.ts) and
[`go/fold_merge_test.go`](../../go/fold_merge_test.go) pin its guards, and
[`ts/test/def/command-action-def.json`](../../ts/test/def/command-action-def.json)
pins it end to end in both builds.

A `POST` to a literal beneath a record's key is named by what it answers
when `POST` is its path's only method, the literal is no verb word, and
every literal between the key and it is singular. It acts on the record
when nothing lies beneath its path and its success response holds no body,
a JSON body with no schema, or an object that declares no properties, or
when it answers the record the key addresses: the record the item route at
that key answers with, else a component named for the record's entity. The
record's entity then takes the route, with the literals after the key as
the action, snake-cased as written and joined, as `desk_marked_read` is
beneath an agent's key, and `why_path` records `command-of-item` with the
entity. A `POST` that answers another record, one that declares `id`, the
key its literal names (`recording_id` beneath `recordings`) or the key of
an item route beneath it, other than the record's own key, is a child
entity, which the command move leaves where it is. EdgeTier's
`POST /interactions/{interaction_id}/recordings` answers a recording that
carries an id of its own, so it is `create` on `recording`, keyed by
`interaction_id`, and `POST /interactions/{interaction_id}/recordings/urls`,
which answers no record, is `create` on `recording` with the action `urls`.
A record that declares no key of its own, such as a transcript that carries
only its call's id, makes no child, so the command move makes the route the
record's action. `commandOfItem` and `childCommand` in
[`ts/src/guide/heuristic01.ts`](../../ts/src/guide/heuristic01.ts) are the
rule, and the rulings tests pin it in both builds on
[`ts/test/def/command-answer-def.json`](../../ts/test/def/command-answer-def.json).

### Methods of one path

After the command move, the methods of a path `/X`, and of its item path
`/X/{id}`, land on one entity, the first of these:

- The entity the `GET` on `/X` lands on.
- The entity the `GET` on `/X/{id}` lands on.
- The entity most of the methods land on. A tie goes to the entity of the
  method considered first, in the order `QUERY`, `POST`, `PUT`, `PATCH`,
  `DELETE`, then to the name that sorts first by code point.

An item path here adds one placeholder right after the collection's last
literal, so a composite key is a path of its own. The methods on other
entities join the chosen one, and an entity the join empties is removed.
Where the chosen entity holds the path already, it keeps its own operations
and actions: a joined operation whose name it has is keyed by its method and
[names its operation](#two-methods-for-one-operation), and a joined action is
written switched off with the reason `same-path`. An action named for the
chosen entity is written switched off with the reason `own-collection`, since
the path is that entity's own collection. Each joined path records `path-methods=<entity>/GET` in its `why_path`, or
`path-methods=<entity>/majority` where no `GET` decided.

A `PATCH` on `/gauges/{gaugeId}` that answers a `MeterReading` joins
`gauge`, the entity of `GET /gauges`. A list of `Parcel` records on
`/yards/{yardId}/crates` beside an item that answers a `Crate` makes both
`parcel`, since the collection's `GET` comes first. `joinPathMethods` in
[`ts/src/transform/entity.ts`](../../ts/src/transform/entity.ts) is the
join, and the rulings tests in
[`ts/test/rulings.test.ts`](../../ts/test/rulings.test.ts) and
[`go/rulings_test.go`](../../go/rulings_test.go) pin each case on
[`ts/test/def/path-methods-def.json`](../../ts/test/def/path-methods-def.json).

### Two methods for one operation

A path can have two methods for one operation, such as a `GET` and a `POST`
that both search. The `GET` has the operation's own key. The `POST` is keyed
by its method, and its `op` names the operation:

```
guide: entity: recipient: path: '/recipients/search': op: list: method: 'GET'
guide: entity: recipient: path: '/recipients/search': op: post: {
  method: 'POST'
  op: 'list'
}
```

Both are points of `recipient.list`. An entry that names its operation comes
after the other entries of that operation, whatever its path, so it never
takes the plain call from one of them. Where it would share a selector,
[the model names it](./model.md#points-with-one-selector): this `POST` is the
action `post_search`. A correction for it goes under the same key, as
`op: post: body: media: 'text/plain'`.

An entry of your own can do the same for a method that the heuristic reads as
another operation. Switch that operation off on the path, and give the method
an entry that names the operation you want:

```
guide: entity: order: path: '/archive/orders': op: create: active: false
guide: entity: order: path: '/archive/orders': op: post: {
  method: 'POST'
  op: 'list'
  transform: res: '`body.result`'
}
```

The `second-method-def.json` cases in
[`ts/test/rulings.test.ts`](../../ts/test/rulings.test.ts) and
[`go/rulings_test.go`](../../go/rulings_test.go) pin both on
[`ts/test/def/second-method-def.json`](../../ts/test/def/second-method-def.json).

### Collections that share a name

After the join, an entity that holds two or more collections named for it,
which share no record, splits. A collection here is a literal that gives the
entity's name and is plural or has an item route right beneath it. Its
record is the one its item route answers with, else the one it answers with
itself, and a collection with no record shares none. Collections that share
a record stay together, as [Collection paths](#collection-paths) describes.

Collections that share a record, or a collection that shares none, take the
literal before them joined to the entity's name when they all follow the
same one, and otherwise keep the entity's name. A version, such as `v1`, `2`
or `2015-01-01`, a parameter, or the entity's own name before the collection
names nothing, and paths that differ only in a version are one collection.

A parameter names nothing only while the name it leaves belongs to no other
collection. Collections that share a named record, and would take a name
another collection takes, take the nearest literal before their parameters
instead, joined to the entity's name when they all follow the same one,
unless the record is the entity's own. A record is the entity's own when its
component name, with the definition's namespace and wrapper affixes cleaned
away, is the entity's name, as `Component` is for `component`. A collection
that answers no named record keeps the name the literal right before it
gives.

The split happens only when it leaves two names or more. Each renamed
collection moves, with its item route and the entity's routes beneath them,
joining an entity of that name where one exists. Each moved path records
`namespace-collection=<entity>` in its `why_path`, an action named for the
new entity is written switched off with the reason `own-collection`, and an
entity the split empties is removed.

`/networking/spaces` and `/observability/spaces` declare no schema, and
`/north/zones` and `/south/zones` answer different records, so they become
`networking_space`, `observability_space`, `north_zone`, and `south_zone`.
`/catalog/books` and `/store/books` share `Book` and stay `book`.
`/environments`, whose item answers an `Environment`, stays `environment`,
and `/verify/environments`, which declares no schema, becomes
`verify_environment`. `/v1/gadgets` and `/v2/gadgets` stay `gadget`, and
`/files` and `/folders/{folderId}/files` stay `file`.

`/apps/{appId}/deployments` and `/sites/{siteId}/deployments` answer a
`DeploymentSummary` and a `DeploymentDetail`, so they become
`app_deployment` and `site_deployment`. `/pages/{pageId}/components`
answers a `Component`, the entity's own record, and stays `component`,
while `/groups/{groupId}/components`, which answers a `ComponentGrant`,
becomes `group_component`. `/teams/{teamId}/members` answers a `MemberRole`
and becomes `team_member`, and `/orgs/{orgId}/members`, which declares no
schema, stays `member`. `separateNamespaces` in
[`ts/src/transform/entity.ts`](../../ts/src/transform/entity.ts) is the
split, and the rulings tests pin each case on
[`ts/test/def/namespace-collection-def.json`](../../ts/test/def/namespace-collection-def.json).

### Deprecated twins

Points of one operation share a selector when they take the same path
parameters, required arguments, and action, so a call reaches only the
first. Where some of them are operations the definition marks
`deprecated: true` and others are not, the current route takes the plain
selector:

- Among paths with no action, a current route is plainer than any
  deprecated one, so each deprecated path takes the literals that set it
  apart as its action. Deprecated `GET /old/widgets` takes `old`, and
  `GET /studio/widgets` stays the plain `list`.
- A deprecated route that shares an action with a current route takes the
  literals that set it apart from the plainest current route, joined to
  that action, and the action it had is written switched off with the
  reason `deprecated-twin`. Deprecated
  `POST /old/widgets/{widgetId}/archive` takes `old_archive` beside the
  current `archive`.

A deprecated route whose literals do not set it apart, or whose joined name
another route of its operation takes, stays as it is. Two routes that share
an action keep it in the guide where both are deprecated, or neither is, and
the model [names all but one of them](./model.md#points-with-one-selector).
`separateSharedPoints` and
`separateDeprecatedTwins` in
[`ts/src/transform/entity.ts`](../../ts/src/transform/entity.ts) make the
separation, and the rulings tests pin it on
[`ts/test/def/deprecated-twin-def.json`](../../ts/test/def/deprecated-twin-def.json).

## Example

For the solar example, the `moon` entity classifies like this (abridged):

```jsonic
entity: moon: {
  name: moon
  path: {
    "/api/planet/{planet_id}/moon": {
      op: {
        create: { method: POST }
        list:   { method: GET }
      }
    }
    "/api/planet/{planet_id}/moon/{moon_id}": {
      rename: { param: { moon_id: id } }   # the item id is canonicalized
      op: {
        load:   { method: GET }
        update: { method: PUT }
        remove: { method: DELETE }
      }
    }
  }
}
```

…and `planet` additionally shows **actions**:

```jsonic
"/api/planet/{planet_id}/terraform": {
  action: { terraform: {} }        # an action on planet, not an entity
  rename: { param: { planet_id: id } }
  op: { create: { method: POST } }
}
```

## Near misses

A near miss is a route whose own evidence names something other than the
entity the guide gave it. Every build that runs the `heuristic01` guide keeps
the list on `result.ctx.nearmiss`. With `why: { show: true }` it also writes
the list to **`apidef-near-misses.txt`** in the working directory, beside
`apidef-warnings.txt`, closest contest first.

The evidence is read per route, from four sources:

| Source | Name |
|---|---|
| `path` | the noun the path's shape gives, as entity naming reads it; a literal of fewer than three letters gives none |
| `response` | the component the success response is named from, after envelopes and generic names are set aside |
| `tag` | the tag, when the guide named the route from it |
| `body` | the request body's component, when the response names no record |

Each name is canonized and singular. Two names agree when the words of one
are a run of the other's words (`contact` and `student_contact`), and a word
of three letters or more agrees with a word it opens (`org` and
`organization`).

A route is reported when a source names something that agrees neither with
the route's entity nor with any of its actions. A tag only ever backs the
entity: where it disagrees, it is the module the route sits in, and the path
outranks it by rule.

The **margin** is the number of sources that agree with the entity, less the
number that agree only with the strongest alternative:

| Margin | Meaning |
|---|---|
| below zero | a rule overrode the route's own evidence, usually one that reads the definition as a whole |
| zero | the evidence was split, and rule precedence decided |
| greater than zero | the entity had more evidence, and a source still disagreed |

Each line is tab-separated: the margin, the route, the entity with the sources
behind it, and the alternatives with theirs, separated by `; `. The
`collection-owner-def.json` fixture gives:

```text
-2	GET /teams	member	team (path, response)
-2	GET /teams/{team_id}	member	team (path, response)
-1	DELETE /teams/{team_id}	member	team (path)
0	GET /plans/{plan_id}/accounts	purchase (response)	account (path)
0	GET /stars	star (path)	repository (response)
```

The first line is the kind to read first: both the path and the response
name `team`, and a rule about the definition as a whole joined the route to
`member` instead. A reading you disagree with is corrected in `guide.aontu`,
as the next section describes. The scoring is the shared table
[`test/near-miss.tsv`](../../test/near-miss.tsv), the line format is
[`test/near-miss-text.tsv`](../../test/near-miss-text.tsv), and the last
column of [`test/def-routes.tsv`](../../test/def-routes.tsv) pins every test
definition's near misses in both ports.

## Correcting the guide

`base-guide.aontu` is the heuristic's output, and apidef overwrites it on
every run. Corrections go in the project's own `guide.aontu`, the entry file
that includes the base guide: anything written below the includes unifies over
the heuristic's defaults, and survives regeneration. Never edit the base guide
itself; the next run replaces it, and the file's own header says so.

The base guide writes every default as an aontu default (`*GET`, `*"id"`),
so your concrete value wins. The shapes you can correct:

```jsonic
@"@voxgig/apidef/model/guide.aontu"
@"./base-guide.aontu"

# Switch off an entity the heuristic invented.
guide: entity: pull_request_merge_result: active: false

# Call a collection named for a verb as an action after all.
guide: entity: upload: path: "/api/upload": action: upload: active: true

# Fold a verb onto its entity as an action, selected at call time with
# `$action`, and address it by the same key as the entity's item path.
guide: entity: pull: path: "/repos/{owner}/{repo}/pulls/{pull_number}/merge": {
  action: merge: {}
  rename: param: pull_number: id
  op: update: method: PUT
}

# Send an upload's body as bytes the API accepts, where the definition
# declares only `text/plain`.
guide: entity: upload: path: "/spaces/{space_id}/uploads": op: create: body: media: "application/octet-stream"

# Ask for the image an operation answers with, rather than the JSON beside it.
guide: entity: avatar: path: "/avatars/{avatar_id}": op: load: response: media: "image/png"

# Read an issue's key from its `key` field, where the definition leaves the
# record untyped. A dotted path, such as `owner.login`, is kept as `from`.
guide: entity: issue: id: from: id: "key"
```

### Read warnings

The guide reports an operation whose read it cannot be sure of, naming the
operation, its method and its route:

| note | when |
|---|---|
| `` list <method> <path> reads `body.<key>` and drops … `` | a list reads one array of records and drops the others beside it |
| `` list <method> <path> reads `body.<key>`, beside data of the object it is in `` | a list reads an array of records, other than the one named for its entity, from an object with data of its own |
| `` <operation> <method> <path> reads `body.<key>` and drops … `` | an operation on one record unwraps one key and drops the values beside it |

For a list and a load alike, an array of records is an array whose items are
objects; `recordLists` in [`ts/src/utility.ts`](../../ts/src/utility.ts) is
that test. Beside one record, the note names every value but those that
describe the answer: its status, its paging, its metadata, and how long it
took. A value dropped there can be one the API gives once. Hetzner answers a
new server beside its `root_password`, and Vercel a new token beside its
`bearerToken`, and an SDK that reads the server or the token alone never shows
them. An entry that reads the whole body keeps them, with the record under its
own name:

```jsonic
guide: entity: server: path: "/servers": op: create: transform: res: "`body`"
```

Such a warning is settled when the guide entry file, or a file
it includes other than the guide model and the base guide, declares the
operation's `transform.res`, whatever its value. A settled warning is logged
at `info` as `warning-resolved`, with its note ending
`resolved in guide.aontu`, and is left out of `warn.history`,
`apidef-warnings.txt` and the count of a partial build. The base guide's own
defaults settle nothing, since they are the reading the warning questions.
Superlog's alert load reads `body.alert` and drops the `activations` beside
it, and this entry settles it:

```jsonic
guide: entity: alert: path: "/alerts/{alertId}": op: load: transform: res: "`body.alert`"
```

An entry that reads `activations` instead settles it too. The operation is
the one the guide holds under that route with the warning's method, keyed
as the guide keys it. `settleReadWarnings` in
[`ts/src/guide/guide.ts`](../../ts/src/guide/guide.ts) is the rule, and the
rulings tests pin it in both builds on
[`ts/test/def/load-drops-def.json`](../../ts/test/def/load-drops-def.json).

### File slots

An action whose route sends or answers bytes is a file slot, and its entry
holds a `binary` map. Each fact is written as an aontu default, so a value in
`guide.aontu` replaces it, and `false` refuses it:

| field | type | meaning |
|-------|------|---------|
| `active` | `boolean?` | `false` gives the action's points no `bn` |
| `field` | `string` or `false` | the entity field that describes the file |
| `head` | `boolean?` | whether a `HEAD` is declared on the route |
| `max` | `number` or `false` | the largest size in bytes the file may have |

A route whose preferred bodies are not bytes, but where bytes are one of the
media types offered, gets a slot written `active: *false`. Its points gain
`bn` only once the slot is switched on and a `response.media` or `body.media`
correction picks the binary media type. The model's `bn` lists what each
fact means and where its default comes from.

```jsonic
guide: entity: track: path: "/tracks/{track_id}/audio": action: audio: binary: {
  field: "audio_info"
  max: 1048576
}
```

### Links to a file

An operation whose answer holds a URL that gives a file, or takes one, has a
`link` map. Each key is where the URL is: a path in the record the operation
answers, such as `download_url` or `asset.upload_url`, or `header:` and the
name of a response header. Each fact is written as an aontu default, so a
value in `guide.aontu` replaces it, and `false` refuses each from `expires`
to `session`. The heuristic never writes the last four:

| field | type | meaning |
|-------|------|---------|
| `active` | `boolean?` | `false` gives the operation's points no such link |
| `slot` | `string?` | the file slot whose bytes the link moves, by its action's name; empty for the entity's own file |
| `dir` | `read` or `write` | whether the link gives the bytes or takes them |
| `expires` | `string` or `false` | the path of the link's expiry: when it ends, or how many seconds it lasts |
| `method` | `string` or `false` | the path of the HTTP method to send |
| `headers` | `string`, map, or `false` | the path of the headers to send; a map gives the path of each header by its name |
| `fields` | `string` or `false` | the path of the form fields to send before the file |
| `digest` | `string` or `false` | the path of a SHA-256 or SHA-512 of the bytes the link gives |
| `session` | `string` or `false` | the dialect of the upload session the URL opens; `graph` is the one the heuristic writes |
| `origins` | `string[]?` | the origins, besides the API's own, where the URL takes the API's credential |
| `send` | `{ method?, headers?, file? }` | what every upload to the URL sends where no answer says it: the HTTP method, the value of each header by its name, and the name of the form field that holds the file |
| `complete` | `{ op, action?, fields? }` | the entity's operation to call once the file has arrived, the action it takes, and the path of each argument's value by the argument's name |
| `media` | `string?` | the media type of the file, for a slot that no operation of the API declares |

Two signs together make a link: a property named for one, and an answer or
an operation that treats it as one.

- The property's name ends in `url`, `uri`, or `link`, and says that bytes
  move, as `download_url`, `putUrl`, and `signedUrl` do.
- An expiry stands beside it, or the method, headers, or form fields to
  send. An operation named for a link, such as
  `POST /reports/{id}/upload_url`, is a sign as well, and a URL in its
  answer then needs no such name.

A name alone gets a link written `active: *false`, after a comment that
gives the reason as `link-weak`. So does a link that nothing gives a
direction, as `link-direction`: switching that one on takes a `dir` too. A
list and a remove have no links, and neither has a property that holds a
list of URLs.

The record is the one the base guide's `transform.res` reads. Where that is
the whole body, each object the body holds is looked into as well. An entry
that sets another `transform.res` names the operation's links again, by
their paths in the record it reads.

```jsonic
# A signed download that no name gives away.
guide: entity: note: path: "/notes/{note_id}": op: load: link: "asset": {
  dir: "read"
  expires: "asset_until"
}

# Files the API serves from another host, with the same credential.
guide: entity: report: path: "/reports/{report_id}": op: load: link: "download_url": {
  origins: [ "https://files.example.com" ]
}

# Storage that asks for a header of its own, and an API that waits to be told.
guide: entity: report: path: "/reports/{report_id}/upload_url": op: create: link: "url": {
  send: headers: "x-ms-blob-type": "BlockBlob"
  complete: { op: "create", action: "upload_done", fields: { upload_id: "id" } }
}
```

The build fails, naming the link, where an active one has no `dir`, an entry
of `origins` is more or less than a scheme and a host, or `complete` has no
`op`. It warns where the entity has no such operation or action. The model's
[`ModelLink`](./model.md#modellink) is what a point carries, and
[`test/link.tsv`](../../test/link.tsv) pins each case in both builds.

### Transfer sessions

An entity whose `PATCH` speaks a resumable upload dialect carries a
`session` map, every value an aontu default:

| field | type | meaning |
|-------|------|---------|
| `active` | `boolean?` | `false` makes the entity an ordinary one again |
| `dialect` | `string` | `tus` or `ietf` |
| `path` | `string` | the route of the append |
| `append` | `string` | the guide operation on that route that appends |
| `offset` | `string?` | the guide operation on that route that reads the record |
| `slot` | `{ entity, action }?` | the file slot the session fills; never written by the heuristic |

A `PATCH` whose media type names a dialect, but which lacks the header that
confirms it, gets a session written `active: *false`. No definition can say
which file a session uploads, so `slot` is for `guide.aontu` alone:

```jsonic
guide: entity: upload: session: slot: { entity: "episode", action: "audio" }
```

The model's `session` lists the dialects and the headers each one sends.

### Uploads in parts

An API can take a file as several requests, and wait to be told that the last
one has arrived. The entity that stands for such an upload has a `session` of
the dialect `parts`, which names operations and says what each one is given.
It has no `path`, `append`, or `offset`. Each value is an aontu default, so one
in `guide.aontu` replaces it, and `false` takes it away:

| field | type | meaning |
|-------|------|---------|
| `active` | `boolean?` | `false` makes the entity an ordinary one again |
| `dialect` | `string` | `parts` |
| `part` | operation, with `first?` | the operation that takes one part, or whose answer hands out a [link](#links-to-a-file) that takes it |
| `complete` | operation, with `list?` and `item?` | the operation that completes the upload; without one, the last part does |
| `abort` | operation | the operation that abandons the upload |
| `held` | operation | the operation that lists the parts the API holds |
| `size` | map | the size of a part, and how many parts there can be |
| `slot` | `{ entity, action }?` | the file slot the session fills; never written by the heuristic |

Each operation is a map:

| field | type | meaning |
|-------|------|---------|
| `active` | `boolean?` | `false` leaves the session without this operation |
| `entity` | `string?` | the entity that has the operation, where the session's own does not |
| `op` | `string` | `load`, `list`, `create`, `update`, `patch`, or `remove` |
| `action` | `string?` | the action the operation takes |
| `fields` | map | the value of each argument and body field, by its name in the definition or in the model |

A value in `fields` is the path of one in the session's record, such as `id`.
The record is what opening the session answers and, for a path that is not
there, what loading the session does. A value in braces is computed for each
request:

| value | what it is |
|-------|------------|
| `{number}` | the part's number, counted from `first`, or from 1 where `part` has no `first` |
| `{range}` | the bytes the part holds and the size of the file, as `bytes 0-999/3980` |
| `{offset}` | the position of the part's first byte in the file |
| `{size}` | how many bytes the part holds |
| `{md5}`, `{sha1}`, `{sha256}`, `{sha512}` | a hash of the part's bytes, in Base64; `{md5:hex}` gives it in hexadecimal |

Text around the braces is sent as it is, so `sha={sha1}` is a `Digest` header,
and `{number}`, `{offset}`, or `{size}` alone is sent as a number. On
`complete`, `{size}` and the hashes are those of the whole file, and the other
three have no value. On `abort` and `held`, none of them has one. What the
caller gave to find the session goes to each operation that has an argument of
the same name, so `fields` need not repeat it. A name that a path and a body
share gives its value to both.

`list` is the body field of `complete` that lists the parts, and `item` is
what one entry of the list holds: a value, or a map with a value for each key.
A path in `item` is one in the record that answers the part, `header:etag` is
a header of the answer to the part's bytes, and a value in braces is that of
the entry's part. Without an `item`, each entry is the whole record that
answered the part. Where the heuristic wrote a map, `guide.aontu` replaces or
takes away its keys one by one, and cannot put a single value in its place.

The numbers in `size` are bytes, but for `count`:

| field | type | meaning |
|-------|------|---------|
| `part` | `number` or `string` | the size of each part but the last, or the path of that size in the session's record |
| `total` | `string` | the path of the file's size in the session's record |
| `min`, `max` | `number` | the smallest and the largest part the API takes; the last one can be smaller |
| `multiple` | `number` | what a part's size is a multiple of |
| `count` | `number` | how many parts an upload can have |

Two signs together make a session:

- An operation takes bytes, or hands out a link that does, and says that they
  are a part: by an argument that numbers it, as `part_number` and the last
  variable of `/uploads/{id}/chunks/{index}` do, or by a `Content-Range`
  header.
- An operation completes the upload: its body lists the parts, as `parts`,
  `part_ids`, and `etags` do, or its name is `complete`, `commit`, `finish`,
  or `finalize`, also with a word such as `upload` beside it. Where it answers
  the finished file, it can belong to the file's entity. Without an action it
  needs such a name at the end of its path, as `/uploads/{id}/complete` has.

The session goes to the entity that has the completion as an action or, where
that is the file's, to the one whose item path both operations extend.

Weaker names count for the first sign where the second is there: a path that
ends in `parts` or `chunks` and, beside a body that lists the parts, an
argument such as `part_id`, `index`, or `block`. One sign alone gets a session
written `active: *false`, after a comment that gives the reason as
`parts-weak`. Some say too little by themselves, and get none: a weaker name,
the name of a completion that has no list, and a list without such a name
whose entries hold neither an `ETag` nor a part's number.

The heuristic writes each value it can prove: the session's id, the part's
number, the range, a `Content-MD5`, a `Digest` whose example shows the
algorithm, and what the session's record holds under the argument's own name.
A `size` that a part requires is `{size}`, the part's own and not the file's,
and one that it can go without gets no value. Any other argument that opening
the session requires as well is the caller's to give, and needs no value here.
A required argument of `part` or `complete` that is left without one switches
the session off as `parts-fill`, and a required key of the list's entries as
`parts-item`. One of `abort` or `held` switches off that operation alone. The
comment names each one, and an entry in `guide.aontu` gives it a value:

```jsonic
# The API wants a hash of each part, and does not show which.
guide: entity: upload: session: {
  active: true
  part: fields: "x-checksum": "{sha256:hex}"
}

# A PUT on the upload itself completes it, and the storage behind the part
# links answers the receipt as an ETag.
guide: entity: import: session: {
  active: true
  complete: { op: "update", list: "chunks", item: { index: "{number}", receipt: "header:etag" } }
  size: { min: 5242880, count: 10000 }
}
```

The build fails, naming the session, where an active one has no `part`, an
operation has no `op`, `first` is not a whole number, a value in braces is none
of these, `complete` has `{number}`, `{range}`, or `{offset}` in its `fields`,
`abort` or `held` has any of them there, or an `item` has no `list`. It warns
where the entity has no such operation or action, the operation has no such
argument, or a required argument has no value. The model's
[`ModelSession`](./model.md#modelsession) is what an entity carries, and
[`test/parts.tsv`](../../test/parts.tsv) pins each case in both builds.

### Relations and areas

The model's [links between entities](./model.md#relations) and its
[areas](./model.md#modelarea) are read from the definition after the guide
is resolved, so the base guide writes nothing for them. Four entries in
`guide.aontu` correct what is read:

| entry | value | effect |
|-------|-------|--------|
| `entity: <e>: relation: <x>: active` | `false` | removes `<x>` from every chain of `<e>`; a chain left empty goes |
| `entity: <e>: relation: <x>` | `{ kind, via? }` | declares a link to `<x>` |
| `entity: <e>: area` | `false`, or a string | `false` leaves `<e>` in no area, and a string names its area |
| `area: <n>: active` | `false` | drops area `<n>`: the model holds no such area, and no entity links to it |

```jsonic
# An agent_id on a ticket is a filter, and the agent no ancestor.
guide: entity: ticket: relation: agent: active: false

# A card belongs to an agent, by a field the definition names `owner`.
guide: entity: card: relation: agent: { kind: "field", via: "owner" }

# Tickets sit in an area no path gives, and cards in none.
guide: entity: ticket: area: "support"
guide: entity: card: area: false

# The `issuing` segment groups nothing.
guide: area: issuing: active: false
```

A declared link to an entity that no chain of `<e>` holds adds a chain of
that one link. It stands after the path chains, among the `query`, `body`
and `field` chains, in code point order of the entity's name. A declared
link to an entity that a `query`, `body` or `field` link already names
replaces that link's `kind` and `via`.

Four declarations add nothing, and each is a warning: one that gives no
`kind`, one that names an entity that is not active, one that names the
entity itself, and one that names an entity the paths already link. An
entry with neither `kind` nor `via`, for an entity that is already linked,
declares nothing and is no warning.

The corrections apply to the chains as they were read. An entity gets no
`field` link to another whose path chains hold it, and still gets none
when that other entity's guide switches the path link off. Declare the
link to have it.

A string names an area as a path segment does, in snake case, so
`"code-scanning"` and `"code_scanning"` both name `code_scanning`. An area
no path gives is created with the string as its `segment`, the first in
code point order when two entities spell it differently. A string whose
snake-case form holds anything but letters, digits and underscores is a
warning, and the entity keeps the area read from its paths.

[`ts/test/relation-cases.json`](../../ts/test/relation-cases.json) pins
each correction on one small definition, and the TypeScript and Go suites
both run it.

### Security schemes and servers the definition omits

A definition can leave out a scheme its API requires, or a server it
answers at. PayConex's declares only HTTP Basic and one server, while the
API signs each request with HMAC in production and takes Basic only on its
certification server. The guide declares both, keyed by name:

```jsonic
guide: security: hmac: { type: 'hmac', primary: true }
guide: server: prod: { url: 'https://api.payconex.net/', scheme: 'hmac' }
guide: server: cert: { url: 'https://api-cert.payconex.net', scheme: 'basicAuth' }
```

The model's `info.scheme` then describes the `hmac` scheme, with every
signing default, beside `basicAuth`; `info.requirement` lists `hmac`
before `basicAuth`; and `info.servers` names both servers with the scheme
each one uses. The [model reference](./model.md#infoscheme) shows the
result.

A `security` entry is a `GuideSecurity`:

| field | type | meaning |
|-------|------|---------|
| `type` | `string` | `hmac`, or an OpenAPI type: `http`, `apiKey`, `oauth2` or `openIdConnect` |
| `primary` | `boolean?` | `true` puts it first in `info.requirement`, before the definition's sets |
| `hmac` | `object` | how an `hmac` scheme signs each request; every field has a default |

An OpenAPI type is described as the same scheme in a definition is, from
the fields its OpenAPI security scheme object takes: `in` and `name` for
`apiKey`, and `scheme`, such as `basic`, for `http`.

The `hmac` defaults are PayConex's published scheme, and a value written
in the guide replaces only its own field:

| field | default | meaning |
|-------|---------|---------|
| `header` | `authorization` | the header the signature is sent in |
| `value` | `Hmac id="{id}", nonce="{nonce}", timestamp="{timestamp}", response="{signature}"` | the header's value |
| `sign` | `{method} {path}\n{nonce}\n{timestamp}\n\n{bodyhash}` | the string the signature is made from |
| `digest` | `sha256` | the signature's digest: `sha256` or `sha512` |
| `key` | `utf8` | how the secret is read as the key: `utf8`, `hex` or `base64` |
| `output` | `hex` | the signature's encoding: `hex`, `base64` or `base64url` |
| `body.digest` | `sha256` | the digest of the request body's hash |
| `body.output` | `hex` | the encoding of the request body's hash |
| `nonce.bytes` | `32` | the number of random bytes in each nonce |
| `nonce.output` | `hex` | the nonce's encoding |
| `time` | `unix` | the timestamp: `unix` seconds, `unixms` or `iso` |
| `path` | `path` | the path signed: `path` alone, or `path+query` |

`value` and `sign` are templates. Each names its tokens in braces, from
`method`, `path`, `query`, `host`, `contenttype`, `nonce`, `timestamp`,
`bodyhash`, `id` and `signature`, and a `\n` in one is a newline. Every
pair of braces that holds no brace is a token, so a template has no
literal braces. The rows of
[`test/template-tokens.tsv`](../../test/template-tokens.tsv) pin how a
template is read.

A guide scheme with `primary: true` comes first in `info.requirement`,
as a set of its own, before the definition's sets. Every other guide
scheme follows them, each a set of its own, in code point order of the
names, so in a definition that declares no security the first guide
scheme in that order comes first. A scheme that
[`require`](#what-every-operation-requires) names is listed as `require`
says instead. A token exchange stays on the definition's scheme it
belongs to, even where a guide scheme comes first. Any guide scheme
makes the API one that authenticates, so `auth` is never `false` beside
one.

A `server` entry is a `GuideServer`:

| field | type | meaning |
|-------|------|---------|
| `url` | `string` | a server the definition declares, whatever trailing slash either has; any other URL adds a server |
| `description` | `string?` | replaces the server's description |
| `scheme` | `string?` | the scheme the server uses by default, by name, or the set of schemes it sends together, their names joined by `+` |

The server whose URL matches takes the entry's name, as `name`, and its
`scheme` and `description`. A URL that matches none adds a server after
the definition's own, in code point order of the names. A URL is read as
a definition's server URL is, so `api.example.com` gains `https://`. A
definition that names no server takes the guide's servers as its list,
and the `server` build option and the `base` variable apply only when
neither one names a server.

A server's `scheme` names one scheme, or a set of them joined by `+`, as
`api_email+api_key`, each one a scheme the definition or the guide
declares. A set's names may come in any order, since apidef sorts them
before it compares them, and the server keeps the value as written. A
name the definition or the guide declares is read as one scheme before it
is read as a set, so a Swagger 2.0 scheme whose name holds a `+` still
names itself. A scheme of the definition that no operation uses, but
a server names, joins `info.requirement` in the set the server names, so
the model describes every scheme a server names. A set whose schemes the
model already describes adds no set, so the set a server names is not
always one that `info.requirement` holds.

The build fails in the guide stage, as it does on an aontu error, with a
message naming the entry, when the guide:

- names a token outside the set in `value` or `sign`, or `{signature}` in
  `sign`, which cannot sign itself;
- declares a scheme the definition already declares;
- marks more than one scheme primary;
- gives a server no `url`, or two servers one URL;
- names, as a server's `scheme`, a scheme neither the definition nor the
  guide declares, or a set that holds one;
- names, as a server's `scheme`, a set that joins an empty name, as
  `hmac+` does, or that names one scheme twice;
- names, in `require` or in `leave.credential.except`, a scheme neither the
  definition nor the guide declares.

A value outside the schema, such as `digest: 'md5'` or `type: 'hamc'`,
fails as aontu reports it. The rows of
[`test/guide-security.tsv`](../../test/guide-security.tsv),
[`test/guide-servers.tsv`](../../test/guide-servers.tsv) and
[`test/guide-declaration-errors.tsv`](../../test/guide-declaration-errors.tsv)
pin each case in both builds, and
[`ts/test/hmac-guide.test.ts`](../../ts/test/hmac-guide.test.ts) runs the
preceding example through the whole pipeline.

### What every operation requires

A definition can say nothing of which calls need a credential. One that a
framework writes from an API's routes, for example, leaves out a check that
runs before any of them. Each operation is then
[`unspecified`](./model.md#what-a-point-says-about-its-credential). `require`
says it once, in the form of a definition's top-level `security`:

```jsonic
guide: security: bearer: { type: 'http', scheme: 'bearer' }
guide: require: [{ bearer: [] }]
guide: entity: token: path: '/oauth2/token': op: create: contract: security: []
```

Over a definition of 25 operations that declares no security,
[`info.credential`](./model.md#infocredential) then counts 24 `required` and
one `none`, the operation that hands out the token.

The list stands in for the definition's own top-level one, for every
operation that has no `security` of its own. A `contract.security` in the
guide replaces either. Each entry is an alternative, which names the schemes
that a call sends together, each with the scopes it asks for, and an empty
`{}` accepts a call without a credential. So `[{ bearer: [] }, {}]` makes the
credential of such an operation optional. An empty list says nothing: the
definition's own list still applies.

An entry may name a scheme the definition declares, one the guide declares,
or, for a GraphQL schema, the one that the `auth` build option describes.
[`info.requirement`](./model.md#inforequirement) then holds the sets as
`require` gives them, so a guide scheme that one of them names is not listed
again as a set of its own. A guide scheme marked `primary: true` brings the
set that holds it to the front.

The rows of [`test/credential.tsv`](../../test/credential.tsv),
[`test/guide-security.tsv`](../../test/guide-security.tsv) and
[`test/resolved.tsv`](../../test/resolved.tsv) pin each case in both builds.
Both suites also read each row whose definition has a top-level list a second
time with that list in the guide, and expect the same.
[`ts/test/guide-require.test.ts`](../../ts/test/guide-require.test.ts) runs an
example through the whole pipeline.

### Leaving operations out

Three switches in `leave` leave operations out by what the definition says
of them, rather than one guide line at a time. Each is off until the guide
sets it, and a build without them is unchanged:

| switch | leaves out an operation |
|--------|-------------------------|
| `deprecated: true` | marked `deprecated: true` |
| `internal: true` | marked `x-internal: true` |
| `credential.except` | whose security none of the schemes it names can meet |

```jsonic
@"@voxgig/apidef/model/guide.aontu"
@"./base-guide.aontu"

guide: leave: deprecated: true
guide: leave: internal: true
guide: leave: credential: except: [ 'bearerAuth' ]
```

Both marks are read on the operation object, and only as `true`. A path
item's mark leaves nothing out. `x-internal` is the one vendor extension
apidef reads, and it reads it only while `internal` is set.

The credential switch reads the security an operation requires as
[a point's `cr`](./model.md#what-a-point-says-about-its-credential) does:
the operation's own list, else the one the guide
[requires](#what-every-operation-requires), else the definition's, with a
guide `contract.security` correction in their place. An alternative is met when
`except` names every scheme it lists. An operation stays when a call needs
no credential: its list is empty, one of its alternatives is an empty `{}`,
or neither the definition nor the guide declares a scheme. It also stays
when a scheme is declared but no list applies to it, since the definition
then says nothing about its security. Each name in `except` must be a
scheme the definition or the guide declares, and an empty list leaves the
switch off.

A left-out operation is not dropped. The base guide writes it
`active: *false`, under a comment naming the switches that left it out,
and does the same for a path whose every operation is left out, and for an
entity whose every path is. A path switched off gives its entity no point
and no parent, and an entity switched off leaves the model, as they do when
`guide.aontu` switches them off. To switch an operation back on, set
`active: true` on it in `guide.aontu`, and on its path and entity where the
base guide switched those off too:

```jsonic
guide: entity: widget: path: "/widgets/{id}": op: update: active: true

guide: entity: gadget: active: true
guide: entity: gadget: path: "/gadgets/{id}": active: true
guide: entity: gadget: path: "/gadgets/{id}": op: load: active: true
```

The build reports how many operations each switch that is set leaves out,
counted before any is switched back on: in an `INFO` log line, in the
model's [`info.leave`](./model.md#infoleave), and in the command-line
tool's `ok` line. An operation two switches leave out counts under both.
The rows of [`test/leave-out.tsv`](../../test/leave-out.tsv) pin which
operations each switch leaves out in both builds, and
[`ts/test/leave-out.test.ts`](../../ts/test/leave-out.test.ts) runs the
switches through the whole pipeline.

### Covering a subset of a large API

**An SDK covers every entity of its API unless there is a specific reason
not to.** Full coverage is the default and the expectation; a narrowed SDK
is the exception, and one that needs stating rather than assuming. A
reduced SDK reports as covering an API it covers a fraction of, and the
fraction is invisible from the outside.

When narrowing is genuinely wanted, **narrow the guide, not the spec.**
Point apidef at the real upstream definition and switch entities off, so
the model still knows what the API contains and the next person can see
exactly what was left out and turn it back on.

`active` is declared `active?: boolean` — OPTIONAL, with no default — and
the base guide writes it only for an entity the heuristic switches off, or
one a [leave switch](#leaving-operations-out) leaves out whole. An
entity whose every operation is an access-token exchange (a `POST` that clears
the spec's `security` and answers with a token) gets the default
`active: *false`, under a comment naming the reason. Every other entity leaves
the slot empty, and that is what lets a project put a DEFAULT there and invert
the rule from a denylist into an allowlist:

```jsonic
@"@voxgig/apidef/model/guide.aontu"
@"./base-guide.aontu"

# Default every entity off, then name the ones this SDK covers.
guide: entity: &: active: *false
guide: entity: card: active: true
guide: entity: payment: active: true
```

**The `*` decides whether this works.** `active: *false` is a default, so a concrete
`active: true` on one entity overrides it. Written as a bare `active:
false` it is a CONCRETE value, and aontu refuses to unify two concrete
values — the build fails with `pref_rank_clash` at
`$.guide.entity.active` rather than giving you an allowlist. The same
applies to a default written in the wildcard at the same rank as another
default: rank one of them with `**` to say which layer is weaker.

Hand-authoring a reduced copy of the spec does the same job and loses the
record of what was dropped, so the model cannot tell a narrowed SDK from a
complete one.

An action needs a CRUD op beside it on the same path: the op names the slot
(`load`, `list`, `create`, `update`, `remove`, `patch`) and the action names
the point within it. An `op` key outside those six needs an `op` that names one
of them, for [a second method of the path](#two-methods-for-one-operation).
Without one it is dropped with a warning rather than resolved.

A custom method, a path whose last element ends in `:<verb>` such as
`/schedules:count` or `/schedules/{scheduleId}:cancel`, reads as its verb
written as a trailing element: the heuristic emits `action: count: {}` and
renames `scheduleId` to `id` exactly as it does for `/schedules/count` and
`/schedules/{scheduleId}/cancel`. The point keeps the path as written, so the
request still goes to `/schedules:count`. See
[How path classification works](../explanation/classification-heuristics.md)
for what the heuristic does on its own.
