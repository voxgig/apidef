# Reference: the internal API model

The model is `result.apimodel`. Its working tree is `main.kit` (the constant
`KIT` is `'kit'`), with four collections:

```
apimodel.main.kit
├─ info    { title, version, servers? }
├─ entity  { <name>: ModelEntity }
├─ area    { <name>: ModelArea }
└─ flow    { <FlowName>: ModelEntityFlow }
```

TypeScript types are in [`ts/src/model.ts`](../../ts/src/model.ts).

## `info`

| field | type | meaning |
|-------|------|---------|
| `title` | `string` | from `spec.info.title` |
| `version` | `string` | from `spec.info.version` |
| `servers` | `{ url, description?, variables?, name?, scheme? }[]` | from `spec.servers`, normalised as `info.servers` describes, with the guide's servers |
| `auth` | `false` | present only when neither the spec nor the guide declares a scheme, or names one in a requirement: `security: [{}]` names none |
| `scheme` | `{ <name>: { type, http?, in, name, prefix, exchange? } }`, or `{ <name>: { type, hmac } }` for an `hmac` scheme | each scheme a set of `requirement` names, keyed by its declared name |
| `requirement` | `string[][]` | the sets of schemes a call can send, each one sent together; present with `scheme` |
| `credential` | `{ required, optional, none, unspecified }` | how many of the spec's operations take each [credential value](#what-a-point-says-about-its-credential); always present |
| `leave` | `{ deprecated?, internal?, credential? }` | how many operations each guide [leave switch](./guide.md#leaving-operations-out) that is set leaves out; present only when one is set |

### `info.servers`

Each entry is the spec's own server, with two normalisations; a spec that
names no server takes one as [the configuration reference](./configuration.md)
describes.

A URL with no scheme is prefixed `https://`, as `api.artic.edu/api/v1` is,
unless it is a path such as `/v1` or begins with a server variable. A
variable followed by nothing, or by a path, query or fragment, stands for
the origin, and one followed by `://` for the scheme, so its value carries
the scheme: `{baseUrl}/v1` stays as written, and the caller passes
`https://api.example.com`. A variable that is only part of the host, as in
`{region}.example.com`, keeps the prefix.

A variable written in Postman's double braces becomes the OpenAPI variable:
`http://{{base_url}}` is `http://{base_url}`, since OpenAPI reads only the
inner pair as the variable and would keep the outer braces in the URL.
Each rewritten name that the server's `variables` does not declare is added
with an empty `default`, so the generated SDK asks its caller for the
value, and one that stands for the origin is described as the origin with
its scheme. A warning names the URL before and after.

Only a name of letters, digits and underscores inside exactly two braces is
rewritten. Any other run of braces, such as `{{{base_url}}}`, `{{base_url}`
or `{{base-url}}`, stays as written, and so does a variable already in
single braces. Each case is a row in `test/servers.tsv`.

A server the guide declares adds `name`, its key in the guide, and
`scheme`, the security scheme the server uses by default, or the set of
schemes it sends together, their names joined by `+`. The guide names
a server of the spec by its URL, whatever trailing slash either has, and
adds a server for a URL the spec lacks, after the spec's own; the
[guide reference](./guide.md#security-schemes-and-servers-the-definition-omits)
gives the rules, and each case is a row in `test/guide-servers.tsv`.

The servers an operation or its path item declares for itself are not in
`info.servers`: each of the operation's points lists them as `sv`, which
[`ModelServer`](#modelserver) describes.

### `info.requirement`

Each entry is a set of schemes that a call can send, an array of their
declared names in code point order, sent together. A pair such as
`X-Auth-Email` with `X-Auth-Key` is one set, beside a set that holds a
bearer token alone. The sets come from each operation's `security` list,
or the spec's own list when the operation has none, reading the paths in
code point order and each path's methods in the order OpenAPI lists
them. A guide's [`require`](./guide.md#what-every-operation-requires)
stands in for the spec's own list here and in the rest of this section.
The first set is the one that holds the primary scheme: the scheme that
every operation accepting a scheme alone lists first, else the first
scheme the spec's own list accepts alone, else the first scheme the spec
declares. A set that holds the primary alone comes before one that pairs
it with another. Every other set keeps the place where it first appears,
and where no set holds the primary, every set keeps its place. No place
counts how many operations accept a set.

An entry that names no scheme, as `{}` does, makes a credential optional
rather than naming a set, so it is left out, and
[the operation's `cr`](#what-a-point-says-about-its-credential) records
it. So is an entry that names a scheme the spec does not declare; an
entry of `require` may also name one that the guide declares. When no
list names a declared scheme, as in a spec that declares a scheme and
applies it nowhere, `requirement` holds the first scheme the spec
declares, alone. Each case is a row in `test/security.tsv`.

### `info.scheme`

Each scheme that a set names, keyed by the name the spec or the guide
declares it under. A GraphQL schema declares none, so there the `auth`
build option describes one, keyed by its own `scheme` or else `apikey`.
`type` is the OpenAPI type, such as `apiKey`, `http` or `oauth2`, or
`hmac`, a type only the guide declares. An `http` scheme also carries
`http`, its scheme word in lower case, such as `bearer`, `basic` or
`digest`.

`in`, `name` and `prefix` say where an OpenAPI type's credential goes.
`prefix` is `Basic` for HTTP Basic, a Swagger 2.0 `basic` scheme included,
and `Bearer` for any other `http` scheme and for `oauth2` and
`openIdConnect`, so `http` is the field that distinguishes a `digest`
scheme from a bearer token. An `apiKey` sent in the `Authorization`
header takes a prefix only when the scheme's or the API's description
shows one. An `hmac` scheme carries an `hmac` block instead, as the guide
merge below describes.

#### `exchange`

A scheme the client can refresh an access token for carries `exchange`. An
exchange comes from the spec's own declaration when it makes one, and
otherwise from an operation that looks like a token endpoint.

When a scheme is `oauth2` and declares a client-credentials flow (an
OpenAPI `flows.clientCredentials`, beside any other flow, or a Swagger 2.0
scheme with `flow: application`), its exchange is that grant, and each
such scheme that a set names carries its own. The solar spec, given such a
flow with `tokenUrl: /oauth/token` and a top-level `security` entry that
names the `planets:read` scope, writes:

```jsonic
exchange: {
  grant: "client_credentials"
  method: "POST"
  path: "oauth/token"
  response: "access_token"
  scope: "planets:read"
}
```

`scope` holds the sorted scope names that the `security` lists give the
scheme and that the client-credentials flow declares, separated by spaces.
Those are the lists that `requirement` is read from, so an operation the
guide switches off still counts, and the spec's own list counts when there
is no operation. A scope the flow declares and no list names is not
requested. Neither is a scope a list names and the flow does not declare, even one
another flow of the scheme declares, because an authorization server may
answer a request for it with `invalid_scope`, as section 5.2 of RFC 6749
provides: a warning names each such scope. When no list names a scope the
flow declares, `scope` is absent and the authorization server applies its
default, as section 3.3 of RFC 6749 provides. The exchange carries no
`active`, because whether a client runs it is the project's choice rather
than the spec's: the project switches it on in its own model.

The token URL is resolved against the first server URL as RFC 3986
resolves a reference, so a server URL without a trailing slash drops its
last segment: `oauth/token` against `https://api.example.com/v1` is
`https://api.example.com/oauth/token`, and against
`https://api.example.com/v1/` it is `https://api.example.com/v1/oauth/token`.
A token URL under the server URL is written as `path`: what follows the
server URL, with no leading slash. It is under the server URL when its path
lies below the server's and the two origins match once each is normalized
as sections 6.2.2 and 6.2.3 of RFC 3986 describe: the scheme and host
without case, and the port as the number it names, so an empty port or the
scheme's default, 80 for `http` and 443 for `https`, is the same as none.
`https://api.example.com:443/v1/token` against `https://api.example.com/v1`
is the `path` `token`. Any other token URL is written as `url`, the absolute
`http` or `https` URL.

Each server variable takes its `default` in both URLs before they are
compared. A variable with no default, or an empty one, stays as written,
so a token URL that repeats the server URL's own variable is still a
`path`, and a token URL left holding a variable anywhere else gives no
exchange. Neither does a flow with no token URL, or one that resolves to
neither form: a warning names the scheme and the token URL, and the
operation rule below still applies. Each case is a row in
`test/token-target.tsv` or `test/client-credentials.tsv`.

Without a declared flow, an operation that trades a credential for an
access token gives the exchange: a `POST` that clears the spec's
`security` and answers with a token field, in a spec whose own `security`
requires a credential. It is written as
`{ path, method, response, request }`, with `request` only when the
operation takes a credential field apidef looks for, and each case is a
row in `test/auth-exchange.tsv`. It goes to the scheme a client would
send alone. An entry that names several schemes together is skipped, and
the scheme is the first of:

1. the scheme that every secured operation lists first;
2. the first scheme in the spec's top-level `security`;
3. the first scheme the spec declares, even one no operation applies.

That scheme keeps the exchange its own flow declares, if it declares one.
When no set names it, a warning names the operation and the scheme, and
no exchange is written. Each case is a row in
`test/client-credentials.tsv`.

The guide can declare schemes the spec omits. A guide scheme marked
`primary` comes first in `requirement`, as a set of its own, and every
other guide scheme follows the spec's sets, each a set of its own, in
code point order of the names. One that the guide's
[`require`](./guide.md#what-every-operation-requires) names is sent as
that list says instead. A guide scheme takes no exchange: an exchange
stays on the scheme it belongs to. `in`, `name` and `prefix` describe an
OpenAPI type only. An `hmac` scheme carries instead an `hmac` block,
every field filled, which says how each request is signed. A PayConex
guide, as the
[guide reference](./guide.md#security-schemes-and-servers-the-definition-omits)
writes it, gives:

```jsonic
scheme: {
  basicAuth: { type: "http", http: "basic", in: "header", name: "Authorization", prefix: "Basic" }
  hmac: {
    type: "hmac"
    hmac: {
      header: "authorization"
      value: "Hmac id=\"{id}\", nonce=\"{nonce}\", timestamp=\"{timestamp}\", response=\"{signature}\""
      sign: "{method} {path}\n{nonce}\n{timestamp}\n\n{bodyhash}"
      digest: "sha256"
      key: "utf8"
      output: "hex"
      body: { digest: "sha256", output: "hex" }
      nonce: { bytes: 32, output: "hex" }
      time: "unix"
      path: "path"
    }
  }
}
requirement: [ [ "hmac" ], [ "basicAuth" ] ]
servers: [
  { url: "https://api.payconex.net/", name: "prod", scheme: "hmac" }
  { url: "https://api-cert.payconex.net", name: "cert", scheme: "basicAuth" }
]
```

Each case of the merge is a row in `test/guide-security.tsv`, and
[`model/apidef.aontu`](../../model/apidef.aontu) declares both shapes.

### `info.security`, before 9.0.0

Before 9.0.0, `info.security` described one scheme, with its name as
`scheme`; its `alternatives` held every other set, each an array of
described schemes; and its `exchange` sat beside them, on a guide's
`primary` scheme where one displaced the spec's. 9.0.0 writes
`info.scheme` and `info.requirement` instead, and the schema no longer
declares the old keys. A consumer that read them reads:

| before 9.0.0 | from 9.0.0 |
|--------------|------------|
| `security`, the scheme a client sends alone | `scheme`, keyed by `requirement`'s names; the set that holds that scheme comes first in `requirement`, where a set holds it |
| `security.alternatives` | `requirement`'s other sets, each in the order it first appears |
| `security.exchange` | the `exchange` of the scheme it belongs to |
| `prefix: "Bearer"` on any `http` scheme but Basic | the same `prefix`, beside `http`, the scheme word |

### `info.credential`

Four integers, always written: how many of the spec's operations are
`required`, `optional`, `none` and `unspecified`, each value as
[a point's `cr`](#what-a-point-says-about-its-credential) defines it. Each
method of each path is one operation, and so is each root field of a
GraphQL schema; an operation no entity models still counts. A guide
`contract.security` changes a route's count only when exactly one guide
entry corrects that route; otherwise the count reads the operation's own
list, else the guide's
[`require`](./guide.md#what-every-operation-requires), else the spec's
list.

When `info.auth` is `false`, every operation is `none`. The converse does
not hold: a spec that declares a scheme and gives every operation
`security: []` counts only `none`, while `info.scheme` still describes
the scheme and `info.requirement` names it. Each case is a row in
`test/credential.tsv`.

### `info.leave`

One integer for each [leave switch](./guide.md#leaving-operations-out) the
guide sets: how many of the spec's operations it leaves out, before
`guide.aontu` switches any back on. Each method of each path is one
operation, and one no entity models still counts. An operation two switches
leave out counts under both. A build that sets no switch writes no
`info.leave`, and a GraphQL schema counts `0` for each switch set.

```jsonic
info: leave: { deprecated: 5, internal: 2, credential: 2 }
```

## `ModelEntity`

| field | type | meaning |
|-------|------|---------|
| `name` | `string` | canonical singular name |
| `fields` | `Record<string, ModelField>` | the data shape, keyed by each field's `n` |
| `op` | `ModelOpMap` | `{ load, list, create, update, remove, patch }` (each `ModelOp` or `undefined`) |
| `id` | `{ field, name }` | which field identifies an instance |
| `relations` | `{ ancestors: ModelRelationLink[][], area?: string }` | the entity's [links to other entities](#relations), and the [area](#modelarea) it sits in |
| `alias` | `{ field: {} }` | field-name aliases (reserved; currently empty) |
| `active` | `boolean` | included in output |
| `session` | `ModelSession?` | present when the entity is a [resumable upload session](#modelsession) |

### `relations`

`ancestors` holds the entity's links to other entities as a list of chains,
each chain a list of links, root first. `area` names the
[area](#modelarea) the entity sits in, and is absent when it sits in none.
A link is a `ModelRelationLink`:

| field | type | meaning |
|-------|------|---------|
| `kind` | `string` | what in the definition makes the link: `param`, `segment`, `query`, `body` or `field` |
| `via` | `string?` | on a `query`, `body` or `field` link, what holds the other entity's id: the query argument as the definition spells it, or the field's name |
| `entity` | `string` | the other entity: its name in `result.apimodel`, and its model path, such as `$.main.kit.entity.planet`, once the model files are unified |

Each kind is read for an entity towards another active entity, never
towards itself:

| kind | what the definition holds |
|------|---------------------------|
| `param` | one of the entity's paths has a literal that names the other entity's collection, followed by a path variable, as `planet` is in `/api/planet/{planet_id}/moon` |
| `segment` | such a literal followed by another literal, as `usage` is in `/v1/usage/normalized-meter-events` |
| `query` | an active `list` or `load` point that is no action has a required query argument named for the other entity's id |
| `body` | an active `create`, `update` or `patch` point that is no action sends a required request-body field named for the other entity's id |
| `field` | the entity has an active field named for the other entity's id |

A literal names an entity's collection when its singular in snake case is
the entity's name. A name is an entity's id name when its snake-case form
is the entity's name followed by `_id`: `agent_id`, `agentId` and `AgentID`
name `agent`, and `tagGroupId` names `tag_group`. A role before the name
makes another name, so `source_account_id` names an entity
`source_account` and never `account`. A plural such as `agent_ids` names
nothing, and neither does a name without `_id`. Each case is a row in
[`test/relation-id-target.tsv`](../../test/relation-id-target.tsv).

A body field is required as the entity's field records it for the
operation: `fields.<name>.op.<opname>.req` where the operation has one,
else the field's `r`.

#### Path chains

A path gives links only from the literals before the entity's own segment.
That segment is the nearest literal before the variable named `id`. In a
path without one it is the last literal that names the entity, and
failing that the path's last literal. Each literal before it that names
another active entity is a link, `param` when a variable follows it and
`segment` otherwise. The links of one path, in path order, are one chain.
The chains below are written `kind entity`:

| entity | paths | `ancestors` |
|--------|-------|-------------|
| `cargo` | `/repos/{owner}/{repo}/cargo/{id}` | `[[param repo]]` |
| `recording_url` | `/interactions/{interaction_id}/recordings/urls` | `[[param interaction, segment recording]]` |
| `org` | `/orgs/{id}/members/{username}` | `[]`, since `members` stands after the entity's own segment |
| `c` | `/a/{a_id}/b/{b_id}/c`, `/b/{b_id}/c` | `[[param a, param b]]` |
| `member` | `/accounts/{account_id}/members/{id}`, `/accounts/me/members/{id}` | `[[param account], [segment account]]` |

The chains of an entity's paths are ordered shortest first, and chains of
one length keep the order of their paths. A chain that a longer one ends
with, link for link in both `kind` and `entity`, is dropped, and so is a
repeat of another chain. Two chains through the same entities by
different kinds both stay. Each case is a row in
[`test/relation-path.tsv`](../../test/relation-path.tsv).

#### One link for each ancestor

An entity gets no `query`, `body` or `field` link to an entity that
stands anywhere in one of its path chains, nor to an entity whose own
path chains hold it. For any other entity it gets at most one such link,
`query` before `body` before `field`. Each is a chain of one link, after
the path chains, in code point order of the other entity's name. Each
case is a row in
[`test/relation-reason.tsv`](../../test/relation-reason.tsv).

A GraphQL schema gets no links and no areas. The guide switches a link
off, declares one, and sets, clears or drops an area: see
[Relations and areas](./guide.md#relations-and-areas).

#### In the model files

An entity file writes each link as a record whose `entity` is a checked
path, and the area as a path:

```jsonic
relations: {
  ancestors: [
    [{ kind: "param", entity: path("$.main.kit.entity.interaction") } { kind: "segment", entity: path("$.main.kit.entity.recording") }]
    [{ kind: "field", via: "tagGroupId", entity: path("$.main.kit.entity.tag_group") }]
  ]
  area: path("$.main.kit.area.issuing")
}
```

The schema applies `refer()` to each link's `entity` and rejects a
missing entity, an entity's child, a target outside `main.kit.entity`, and,
in the entity's own file, a link to the entity itself. The `area` must be a
node of `main.kit.area`. A project can declare the entity again, to add keys
of its own such as `active: false`.
`result.apimodel` holds entity and area names, and the file builder
writes the paths. An entity with no chain and no area has no `relations`,
in `result.apimodel` or in its file, and the schema gives the unified
model `ancestors: []`.

### `relations.ancestors`, before 10.0.0

Before 10.0.0, a link was the other entity alone: its name in
`result.apimodel`, and `path("$.main.kit.entity.planet")` in a model
file. A chain held one link for each literal followed by a path variable
other than `id`, wherever in the path it stood, so
`/orgs/{id}/members/{username}` made `member` an ancestor of `org`.
10.0.0 writes a record for each link, reads a path only before the
entity's own segment, and adds the other four kinds and the areas. A
consumer that read the old chains reads:

| before 10.0.0 | from 10.0.0 |
|---------------|-------------|
| a bare link, `planet` | a link whose `kind` is `param`, with the bare link as its `entity` |
| chains of bare links alone | chains that can also hold `segment` links, followed by the chains of one `query`, `body` or `field` link; a path parameter fills each `param` link, and no other |
| a link for a literal after the entity's own segment | no link |

### `ModelField`

| field | type | meaning |
|-------|------|---------|
| `n` | `string` | canonical field name, matching its map key |
| `h` | `string` | human title derived from `n`, such as `created_at` → `Created At` |
| `t` | `string` or `array` | validator token — `` `$STRING` ``, `` `$NUMBER` ``, `` `$BOOLEAN` ``, `` `$ANY` ``, …, or a `` `$ONE` `` union of tokens, such as a type that may be null |
| `r` | `boolean` | required: every copy of the record requires it (see [What an answer gives the entity](#what-an-answer-gives-the-entity)) |
| `a` | `boolean` | included in output |
| `op` | `{ [opname]: { req, type } }` | an operation's own `req` and `type`, where its `req` differs from `r` or its request sends the field as another type than `t` (see [What a request sends as another type](#what-a-request-sends-as-another-type)) |
| `syn` | `boolean?` | apidef added the field, and no schema property declares it |
| `union` | `{ count, branches, depth }?` | the unions in the field's schema that name no discriminator (see below) |
| `sh` | `string?` | the property's `description`, reduced to one sentence |
| `ro` | `boolean?` | the spec says a client must not send this field |
| `wo` | `boolean?` | the spec says the field is never returned |
| `de` | `boolean?` | the spec marks the property deprecated |
| `fo` | `string?` | the property's `format`, trimmed (`date-time`, `password`, …), or `binary` for Swagger 2's `type: file` |

The last five are present only when the spec states them, and the three flags
only when the spec states them **true**. Each defaults to false in OpenAPI, so
an absent key and an explicit `false` carry the same information.
That distinction matters: an absent key means the spec said nothing, never
that apidef dropped it.

`syn` is `true` on a field apidef adds itself: the `` `$STRING` `` `id` an
entity needs to carry an identity no record declares (a composite identity,
or a record addressed by an `id` parameter), and the field an array request
body is sent from. A field read from a response example is not synthetic, as
the example shows the record holding it, and a field any schema property
declares loses the mark. A consumer reads `syn` to tell a field the record
returns from one it never does, such as when deciding whether a load can
check the identity of the record it answers.

`union` is present where the field's schema, or a schema beneath it, is a
`oneOf` or an `anyOf` of two or more types beside `null` and has no
`discriminator`, so nothing says which branch a value follows. `count` is the
number of such unions, and `branches` the most branches that one of them has.
`depth` is the number of steps from the field's schema to the farthest union,
where each key and each list item is a step. References count too, circular
ones included, and the field's own union counts once. A consumer reads it to
say why a value passes through as it is. The rulings tests pin it for a whole
definition on
[`ts/test/def/cycle-union-def.json`](../../ts/test/def/cycle-union-def.json).

Swagger 2's `type: file` states its format in the type. OpenAPI 3 writes a
file as `type: string` with `format: binary`, and a Swagger 2 file is
recorded as that equivalent: a `` `$STRING` `` field with `fo: binary`,
unless the property states a `format` of its own. Without `fo` the field
would read as text. `test/allof-field.tsv` pins each case.

Where two schemas for one field disagree — a response marking a field
`readOnly` and a request body listing it as ordinary — the first declaration
wins in operation precedence order, which reads the response first. A spec
that does both contradicts itself, and believing the restriction costs a
caller one field they might have been able to send, while believing the
omission sends a value the server rejects.

`fo` is the exception: a format describes the type it is declared on, so a
field takes `fo` only from a declaration of its own type, and a type that
allows null counts as the type beside the null. A number first declared
without a format gains none from a request that sends it as a `date`
string. `test/field-merge.tsv` pins each case.

`t` comes from the property's `type`, trimmed and read in any letter case, so
`File` is Swagger 2's `file`. A type apidef does not know, such as `symbol`,
counts as no type, so the field is `` `$ANY` `` unless the name says what it
holds. `test/validator.tsv` pins each type.

OpenAPI 3.0 ignores the siblings of a `$ref`, so a definition describes a
referenced value by wrapping the `$ref` in an `allOf` beside a member that
holds only the description. An `allOf` whose members are one scalar schema
and any number of members holding only `description`, `title`, `example`,
`nullable` or `deprecated` is read as that scalar. A scalar schema has the
type `string`, `integer`, `number` or `boolean`, alone or listed with `null`,
and composes nothing. The field reads the schema of the scalar with the
describing members laid over it, and the property's own keys over those. So
it takes the `type` and `format` of the scalar, and prefers a description
from the property or a describing member to the one the scalar carries. A
`$ref` to a string with `format: oid`, described that way, gives a
`` `$STRING` `` field with `fo: oid`. Any other `allOf`, such as one of
objects, has no `type` of its own, so its field is `` `$ANY` `` unless the
name says what it holds, such as an id, a count, or a flag.
`test/allof-field.tsv` pins each case.

A field that may be null has the type `` [`$ONE`, [<type>, `$NULL`]] ``. An
OpenAPI 3.1 type list that names `null` beside one type gives it, in the
list's order, and so does OpenAPI 3.0's `nullable: true` beside a `type`,
which adds `` `$NULL` `` after the type. As OpenAPI 3.0.3 defines it,
`nullable` takes effect only where the same schema declares a `type`, so a
`nullable` with no `type` beside it adds nothing, with or without an `enum` or
a `const`. A field reads `nullable` as it reads a type list: an `enum` or a
`const` that leaves `null` out does not take the null away. An `allOf` read as
one scalar admits null only when every part that declares a `type` admits it,
by `nullable: true` or by listing `null`, so a describing member's `nullable`
adds nothing, and a property whose own `type` leaves `null` out keeps it out.
`test/field-nullable.tsv` pins each case.

A field typed `` `$ANY` `` takes a type from its name where the name says what
it holds: an id, or a name such as `url` or `email`, is `` `$STRING` ``, a
count or a page size `` `$INTEGER` ``, a measure such as `price` or `latitude`
`` `$NUMBER` ``, and a flag such as `is_open` or `enabled` `` `$BOOLEAN` ``. A
`` `$STRING` `` named as a flag is `` `$BOOLEAN` `` too. A type that may be
null is read by its other member and keeps its null, so a string named
`is_open` that may be null is `` [`$ONE`, [`$BOOLEAN`, `$NULL`]] ``.
`test/infer-field-type.tsv` pins each name.

A point's request body properties become fields from the body its guide's
`body.media` names, else from the body the body step prefers, of whatever
media type: an operation that takes only a form or a multipart body gives the
entity that form's fields. A Swagger 2 `formData` parameter gives a field that
is required when the parameter is.

A JSON request body that is an array has no properties, so the point that
sends it declares one field for it: the field its `t.req` sends the array
from. The field takes the array schema's own type, so it is `` `$ARRAY` ``,
or `` [`$ONE`, [`$ARRAY`, `$NULL`]] `` for a body that may be null, by a type
list, by OpenAPI 3.0's `nullable`, or by a `oneOf` or `anyOf` of the array and
`null`, where null also passes the body's `const` or `enum` and every `allOf`
part. Unlike a field, a body whose `const` or `enum` leaves `null` out is
never null. It is never required, because every field is also part of the
record, and no record holds the list. Its `sh` is the request body's
description, else the array schema's. A remove point declares it too, though
nothing else a remove sends or answers becomes a field. A point that is an
action declares none, as an action's body never describes the record. A
Swagger 2 `body` parameter is the request body: its properties become fields
as an OpenAPI 3 body's do, and it is never an argument.

### What an answer gives the entity

An operation's answer gives the entity the fields of the record its `t.res`
reads: the property a `` `body.<path>` `` names, the items of a list found
there, or the record under the key of an item envelope. A transform that
reads the whole body reads it as the record. The keys beside the record are
not fields, so a load that answers `{ monitor, incidents }` and reads
`` `body.monitor` `` gives the fields of the monitor alone, and a list that
answers `{ samples, since, until }` and reads `` `body.samples` `` gives
those of one sample. The answer is the operation's `200`, else its `201`,
else its `202`, so a create that answers only `201` gives the fields the
server adds, such as the record's identifier. A list's request body is its
filter, and gives no fields.

A `oneOf` or `anyOf` of one schema beside members that pass only null, which
is how FastAPI writes an optional record, reads as that schema at each step:
the property a path names, the items of a list, and the record under an item
envelope's key. So an envelope whose `data` is `anyOf[$ref Summary, null]`
gives the fields a plain `$ref Summary` gives, each as required as `Summary`
declares it. The fields of a record read such a union among its `allOf`
members the same way, and so do those of a request body. A union of two
records stays a union at each step, and gives the fields described next.
[`test/transform-place.tsv`](../../test/transform-place.tsv) and
[`test/allof-record.tsv`](../../test/allof-record.tsv) pin the rule in both
builds, and the nullable-record tests pin it for a whole definition on
[`ts/test/def/nullable-record-def.json`](../../ts/test/def/nullable-record-def.json).

A `oneOf` or `anyOf` of several objects, beside any members that pass only
null, gives the fields of each object. A field is required only where every
object requires it, and its type is each type the objects declare for it, as
a `` `$ONE` `` where they differ. So list items written as
`anyOf[$ref ModelResponse, $ref TextModelResponse]` give the fields the two
share and the fields each adds, and an object with no properties, such as an
empty answer, leaves every field optional. The union counts wherever an
`allOf` member would: in an answer, among a record's members, and in a
request body. The fields do not say which object declares each, so a
discriminator reads as one more field.
[`test/allof-record.tsv`](../../test/allof-record.tsv) pins the rule in both
builds, and the record-union tests pin it for a whole definition on
[`ts/test/def/record-union-def.json`](../../ts/test/def/record-union-def.json).

A field is required, with `r` true, only when every copy of the record
requires it. A copy is the record a load, list, create, update, or patch
reads from its answer, an action's answer when its record is the entity's,
and the type a GraphQL operation returns. A copy that lacks the field, or
holds it without requiring it, makes it optional, so a field only a list's
copy carries is optional. An answer that declares no fields is no copy. A
`202` answer describes the request, not the record, so its fields reach the
entity but it is no copy. A request body is no copy either, as it leaves out
what the server assigns, and neither is a record read from a response
example, which says nothing of what is required. With no copy at all, `r`
comes from the first declaration in operation precedence order: `load`,
`create`, `update`, `patch`, then `list`. Where an operation's own
declaration differs from `r`, `op.<name>` records its `req` and `type`, so a
create still requires what its request body requires.
[`test/transform-place.tsv`](../../test/transform-place.tsv)
pins where an answer's record is read in both builds, and the rulings tests
pin both rules for whole definitions on
[`ts/test/def/record-envelope-def.json`](../../ts/test/def/record-envelope-def.json),
[`ts/test/def/created-answer-def.json`](../../ts/test/def/created-answer-def.json)
and [`ts/test/def/record-copies-def.json`](../../ts/test/def/record-copies-def.json).

### What a request sends as another type

A request can send a field as a type the record does not hold it as: a create
takes a `note` as a string, and its answer holds the `note` as an object.
`op.<name>` records the type the request declares, even where its `req` is the
same as `r`. So a consumer types what a call sends from `op.<name>.type`, and
from `t` where the operation has no entry. A type that allows null differs
from the same type without it.

An answer that declares another type than `t` gets an entry only where its
`req` differs too. Before 11.1.0 the same held for a request, so its type could
be lost. [`test/field-merge.tsv`](../../test/field-merge.tsv) pins each case in
both builds.

## `ModelOp`

| field | type | meaning |
|-------|------|---------|
| `name` | `string` | `load`/`list`/`create`/`update`/`remove`/`patch` |
| `points` | `ModelPoint[]` | every concrete path/method producing this op, the longest `q.exist` first; among points of one length a plain point comes before an action point, actions sort by `q.$action`, and then `q.exist` decides |

An operation's name is the one the guide gives it, which reads the response
as well as the route: a `GET` whose body is one object in which the guide
finds no array of records to list is a `load`, even where its path ends in a
plural, as [Response envelopes](./guide.md#response-envelopes) describes.

### `ModelPoint`

The shared `%op-points` type defines each item in an operation's `points`
list. Required attributes use one character; optional metadata uses two.

| field | type | meaning |
|-------|------|---------|
| `a` | `boolean` | included in output; defaults to `true` |
| `k` | `string` | transport kind; defaults to `http`, or `graphql` |
| `m` | `string` | HTTP method |
| `o` | `string` | source path or GraphQL root field |
| `s` | `PathSegment[]` | resolved path: `{ var }` for an element that is one placeholder, naming one of `g.params`, and `{ lit }` for any other element, where a placeholder beside other text takes its argument's `n` (`{thread_id}.json`); renames are already applied |
| `r` | `{ param, query, header, cookie }` | argument renames, keyed by original name |
| `g` | `{ params, query, header, cookie }` | argument lists using `%point-args` |
| `q` | `{ exist: string[], $action? }` | how a call selects this point: its path parameters and required arguments, the field a required JSON array body is sent from, and its action |
| `t` | `{ req, res, page? }` | request/response envelope handling (defaults `` `reqdata` `` / `` `body` ``, and `` `reqdata.<field>` `` for a JSON array body); a list's `page` holds body paths to its page's `total`, `cursor`, `more` flag and `next` link, the number of `pages` and the `size` of each, `param` the parameters that ask for a page by its number, size or cursor, and `start` the first page's number where it is zero, as the guide's `transform.page` names them |
| `rb` | `ModelBody?` | the request body's media type and encoding, present only when the body is not JSON alone |
| `bf` | `string[]` or `false`, optional | the [properties a JSON request body declares](#request-body-fields), named as the entity's fields are; `false` when it declares none |
| `br` | `string[]` or `false`, optional | the names in `bf` that [the body requires](#what-a-request-body-requires); `false` when it requires none |
| `nb` | `boolean`, optional | `true` when the operation [declares no request body](#modelbody) and its method may carry one |
| `rs` | `ModelBody?` | the media types a success response declares, present only when one declares a body |
| `bn` | `ModelBinary?` | the facts of the [file](#modelbinary) a point moves, itself or by a link its answer hands out |
| `sv` | `ModelServer[]?` | the [servers the operation, or its path item, declares](#modelserver) for itself, each variable at its default; present only when one of them declares a server |
| `co` | `object?` | operation contract identity |
| `cr` | `string`, optional | what the source says about the credential the operation needs: `required`, `optional`, `none` or `unspecified`, as [the next section](#what-a-point-says-about-its-credential) defines them; written on every point |
| `li` | `boolean` or `object`, optional | live invocation hint |
| `gq` | `object?` | GraphQL document, variables, and pagination |

### What a point says about its credential

`cr` states what the API definition says about one operation, never what
the API accepts in practice. It reads the operation's resolved
`security` list: the operation's own, else the one the guide
[requires](./guide.md#what-every-operation-requires) of every operation,
else the spec's top-level list, replaced by the `contract.security` of
the guide entry the point came from when that entry gives one. A Swagger
2.0 spec reads the same way, with `securityDefinitions` for its schemes.
Each entry of the list is one alternative, and an alternative names the
schemes it sends together.

| `cr` | when |
|---|---|
| `required` | the list is not empty, and every alternative names at least one scheme |
| `optional` | an alternative names no scheme, as `{}` does, so a call without a credential is one of the alternatives |
| `none` | the list is empty, as `security: []` is, or neither the spec nor the guide declares a scheme |
| `unspecified` | the source does not say: a scheme is declared and no list applies to the operation, as in every GraphQL schema whose guide gives none |

A scheme counts as declared when the spec has a `securitySchemes` or
`securityDefinitions` entry, or a `security` list with an entry anywhere,
or the guide's `security` declares one. A list counts a name as written,
so an alternative naming a scheme the spec never defines still makes the
operation `required`, and a spec that defines no scheme and whose only
`security` is `[{}]` makes its operations `optional`.

`unspecified` is not `none`. A spec that declares an API key and gives no
operation a list says nothing about whether a call needs the key, so its
operations are `unspecified`. Only an empty list, or an API with no scheme
at all, says that a call needs none. Where you know what the calls need, the
guide's `require` says it for all of them at once.

A GraphQL schema declares no HTTP authentication, so its points are
`unspecified`, unless the guide's `require` or a field's `contract.security`
gives a list, which they then read as any other point does. Where the `auth`
build option sets `active: false` and the guide declares no scheme,
`info.auth` is `false` and every point is `none`.

Four public definitions in
[`ts/test/authshape/`](../../ts/test/authshape/) run through the whole
build in `ts/test/authshape.test.ts`. One of them declares two API keys
and gives `GET /api/{ip}` the list `[{}, {ApiKeyAuth: []}, {ApiKeyQuery: []}]`,
which is `optional`, and `GET /api/usage` the list `[{ApiKeyAuth: []}]`,
which is `required`. Each case is a row in `test/credential.tsv`.

### Points with one selector

A call reaches the first point whose `q` it meets. Where two points of one
operation come out of the guide with the same `q`, the `select` pass gives
all but one of them an action, so that a call reaches each. The GraphQL field
that names the entity keeps the selector, else the first point that the
definition doesn't mark as deprecated. Where that one answers a file, such as
CSV, the first that answers JSON keeps it instead, so that a plain call
answers a record. Each other point takes its action from its own words:

| point | action | example |
|-------|--------|---------|
| a GraphQL field | the field's words less the entity's name | `issueSearch` beside `issues` takes `search` |
| another path | the literals that the other path lacks, joined to the action it has | `POST /store/orders/{orderId}/ship` beside `POST /depot/orders/{orderId}/ship` takes `store_ship` |
| another method of the same path | the method, joined to the action it has | `PUT /orders/{orderId}/import` beside `PATCH /orders/{orderId}/import` takes `put_import` |
| the same path in another format | the format, joined to the action it has | `GET /bills/{billId}.pdf` beside `GET /bills/{billId}` takes `pdf` |
| a file whose path names no format, beside the same path for JSON | the format of its answer | `GET /incidents`, which answers `application/xml`, beside `GET /json/incidents` takes `xml` |

Where another point of the operation has that action, a field takes all of
its words and a path all of its literals. A method has no longer form, so
`put_import` serves each such path of the entity, as `import` does, where
their arguments differ. The build logs each action it gives. A path can have
[two methods for one operation](./guide.md#two-methods-for-one-operation), and
the second one comes last. An action that the guide entry file gives one of the
paths or fields sets them apart before this pass, so a name of your own stays. The methods of
one path share the path's action, so this pass joins the method to your name
as well, as in `put_load_file`.

Two paths that differ only in their query string, or only in a `:` where the
other has a `/`, keep one selector, and the build warns that only the first
is ever chosen.

### `ModelArg`

Required attributes use one character; optional metadata uses two, except
`style` and `explode`, which keep their OpenAPI names.

| field | type | meaning |
|-------|------|---------|
| `k` | `string` | argument kind: `param`, `query`, `header`, or `cookie` |
| `n` | `string` | argument name: the declared name of a `query`, `header`, or `cookie` argument, and a path parameter's canonical name (for example, `id`), unless the guide renames it |
| `r` | `boolean` | required |
| `t` | `any` | validator token or validator expression |
| `a` | `boolean` | included in output; defaults to `true`, and `false` for a header a session's dialect sends itself |
| `or` | `string?` | original wire name (for example, `planet_id`) |
| `ex` | `any?` | advertised parameter example or schema default |
| `style` | `string?` | how a `query`, `header`, or `cookie` argument sends a list or a map, such as `form`, `simple`, or `deepObject` |
| `explode` | `boolean?` | whether each item of that list or map is sent as its own entry |

A GraphQL point's `gq.vars` binds each of its root field's arguments, by
`name`, to the request field `from` names. The input object of a mutation that
takes only one, such as `issueCreate(input:)`, is the whole request, written
`from: ""`, and the point's [`bf`](#request-body-fields) names its fields.
Every other argument is a `param` of the point, and its variable reads the
parameter's `n`:

| the argument | `n` | `t` |
|--------------|-----|-----|
| a scalar, or a value of an `enum` | its name in snake case, singular: `labelId` is `label_id` | the type of the scalar, or `$STRING` for an `enum` |
| an input object, a query's `filter` among them | its own name | `$OBJECT` |
| a list of either | its name in snake case, singular | `$ARRAY` |
| a list of input objects, such as `cartLinesAdd(lines:)` | its own name | `$ARRAY` |

A scalar that the schema defines itself, such as `DateTime`, has the type
`$ANY`. An argument is required, and in `q.exist`, where its type is not null
and the schema gives it no default.

`gq.doc` selects the scalar fields of the entity's type, and the `id` of each
relation to one record. A type that has neither is asked for `__typename`, a
union for `__typename` and the `id` of each member that has one, and a scalar
for nothing. A variable has the default that its argument has in the schema.

A parameter with no name, or whose `$ref` resolves to nothing, is dropped with
a warning. So is a header parameter named `Accept`, `Content-Type` or
`Authorization`, in any case, in an OpenAPI 3 definition, which the OpenAPI
specification says to ignore: the responses, the request body, and the
security schemes declare those. A Swagger 2 definition keeps them.

A header parameter that carries the credential is dropped with a warning
too, in either version: one named, in any case, as the header of an
`apiKey` scheme the operation can be called with. Those are the schemes
`info.scheme` describes that the operation's resolved `security` list names,
or all of them where no list applies, so a scheme the guide declares counts.
The client sends the credential in that header itself, so the parameter is
neither an argument nor in `q.exist`. A parameter of an operation whose list
names only other schemes, or is empty, stays an argument.
`test/credential-headers.tsv` pins the choice of headers in both ports, and
`ts/test/apikey-header.test.ts` the points of a definition that declares the
scheme and of one whose guide does.

OpenAPI 3 and Swagger 2 both forbid a parameter list to repeat a location and
name. A list that does keeps its first declaration, and a warning names each
repeat it drops. Header names compare in any case. An operation's own
parameter of the same location and name as one its path item declares
replaces that one, in its place, with no warning: the specification allows
the override.

A path placeholder that no declared parameter fills still needs a
value, so it becomes a required string `param` under its own name, renamed as
the path's other placeholders are, again with a warning. A placeholder that a
declared parameter fills under its renamed name is left alone.

A parameter declared with no `in` names no location. One whose name is a
placeholder of the path, written exactly as the placeholder spells it, is that
path parameter: it is required, and it takes the name its placeholder takes in
`s`. Any other is a `query` argument. Either way a warning names the
parameter, so the definition can be corrected.

An argument's `t` comes from its parameter's `schema`, or for a Swagger 2
parameter from the parameter itself, read as a field's `type` is. A Swagger 2
`type: file` outside a form is a binary string, so its argument is
`` `$STRING` ``, and a type apidef does not know is `` `$ANY` `` unless the
name says what it holds.

A `query`, `header`, or `cookie` argument always records `style` and
`explode`, so a consumer needs no table of defaults. They are the
parameter's own where it declares them. Otherwise `style` is `form` for a
query or a cookie and `simple` for a header, and `explode` is `true` for
`form` alone. A Swagger 2 array declares a `collectionFormat` instead, and
`csv` when it states none:

| `collectionFormat` | `style` | `explode` |
|---|---|---|
| `csv` | `form`, or `simple` for a header | `false` |
| `ssv` | `spaceDelimited` | `false` |
| `pipes` | `pipeDelimited` | `false` |
| `tsv` | `tabDelimited`, which OpenAPI 3 has no style for | `false` |
| `multi` | `form` | `true` |

A `param` argument records neither. Nor does one whose parameter declares
`content` instead of a `schema`, since its media type says how it is sent.
`test/arg-style.tsv` pins each case in both ports.

A Swagger 2 `formData` parameter is a field of the request body, as a `body`
parameter is the body itself, so neither is ever an argument, and neither
joins a point's `q.exist`. The type a `formData` parameter declares is read
by `rb`, and by the entity's fields where its form is the body they come
from. A required `formData` file is therefore a binary field of `rb`, and a
`` `$STRING` `` field with `fo: binary` wherever its form gives the entity
its fields. `test/param-schema.tsv` pins each parameter,
`ts/test/declared-type.test.ts` one file in both places, and
`ts/test/swagger-twin.test.ts` a Swagger 2 definition that builds the model
its OpenAPI 3 twin does.

### Argument names, before 11.0.0

Before 11.0.0, every argument's `n` was its declared name in snake case and
singular, so a caller could not pass a name the API documents. 11.0.0 keeps
the declared name of a `query`, `header`, or `cookie` argument, and a
point's `q.exist` lists that name where the argument is required. A path
parameter is named as before, and no argument's `or` or `t` changes. A
consumer that read the old names reads:

| before 11.0.0 | from 11.0.0 |
|---------------|-------------|
| `include_source`, for the query parameter `include_sources` | `include_sources` |
| `page_size`, for `pageSize` | `pageSize` |
| `x_request_id`, for the header `X-Request-Id` | `X-Request-Id` |
| `metric_in`, for `metric[in]` | `metric[in]` |
| `owner_id`, for the path parameter `{ownerIds}` | `owner_id` |

A project that wants an old name keeps it with a rename in the guide, under
the argument's path and location, keyed by the declared name:

```aontu
guide: entity: item: path: "/items": rename: query: { include_sources: include_source }
```

A rename keyed by the old name works too, so an argument a guide renamed
before 11.0.0 keeps the name it gave. The
[guide reference](./guide.md#query-header-and-cookie-names) lists the keys a
rename accepts.

### `ModelBody`

`rb`, the request body, and `rs`, the success response, share one shape. A
point carries `rb` when its operation declares a request body that is not
JSON alone. When the body would be sent as `application/json` and every other
media type the operation accepts is JSON too, the point carries none, and its
body is sent as JSON. A point carries `rs` whenever a success response
declares a body, JSON alone included, so a point without `rs` declares no
response body at all.

A point carries `nb: true` when its operation declares no request body and
its method gives a body a meaning: a `POST`, `PUT`, `PATCH` or `QUERY` with
no `requestBody` in OpenAPI 3, or with no `body` or `formData` parameter in
Swagger 2. A generator reads it to leave the body out, since a server may
refuse one it does not declare. An operation for which `guide.aontu` names a
`body.media` takes a body, so its point carries no `nb`, and nor does a
`GET`, `HEAD`, `DELETE` or `OPTIONS` point, where a body has no defined
meaning. A model from an earlier apidef carries no `nb` at all, so an absent
`nb` says nothing.
[`test/no-body.tsv`](../../test/no-body.tsv) pins the rule in both builds.

| field | type | meaning |
|-------|------|---------|
| `kind` | `string` | how the body is encoded: `json`, `raw`, `multipart`, or `form` |
| `media` | `string` | the media type of the body: the request's `content-type`, or the type to ask a response for |
| `binary` | `boolean?` | `true` when a `raw` body is bytes rather than text |
| `fields` | `ModelBodyField[]?` | the fields of a `multipart` or `form` body, in code point order of `name` |
| `alternatives` | `ModelBody[]?` | the operation's other media types, in preference order; on `rb` and `rs` only |

Each `ModelBodyField` names one field of the body:

| field | type | meaning |
|-------|------|---------|
| `name` | `string` | the field name as the definition spells it, which is the name sent |
| `required` | `boolean?` | `true` when the body requires the field |
| `binary` | `boolean?` | `true` when the field carries a file |
| `list` | `boolean?` | `true` when the field is an array sent as one field per item |
| `join` | `string?` | the delimiter joining an array field's items into one value |
| `style` | `string?` | `deepObject` when the field's `encoding` declares it, so the field goes out in brackets: `metadata[plan]=gold` |
| `media` | `string?` | the content type the definition declares for the field: its `encoding` entry, else its `contentMediaType` |

As with the field flags, `required`, `binary` and `list` are present only
when true. An array field carries `list` or `join`, never both. One whose
`style` is `deepObject` carries `list`. OpenAPI 3.0 counts a field's `style` for
a `form` body alone; the model records `deepObject` for a `multipart` field too,
as Stripe's file upload declares it.

**Media types.** An OpenAPI 3 operation's are the keys of
`requestBody.content`. A Swagger 2 operation with a `body` or `formData`
parameter takes its own `consumes`, else the document's, and an operation's
parameter replaces the path's of the same location and name. When neither
declares any, a `body` parameter is `application/json`, `formData` holding a
`file`, or an array of files, is `multipart/form-data`, and other `formData` is
`application/x-www-form-urlencoded`. Each `formData` parameter is a field of
the body, and a `type: file` field is binary.

A success response is a `2XX` one; `default` and the other statuses do not
count. An OpenAPI 3 operation's response media types are the keys of every
success response's `content`. A Swagger 2 operation's are its own
`produces`, else the document's, else `application/json`, when a success
response has a `schema`, the first such response by status giving it. A
response's `encoding` is ignored, as OpenAPI applies it to request bodies
only.

**Kind.** `application/json`, `text/json`, and every `+json` type are `json`;
`application/x-www-form-urlencoded` is `form`; every `multipart/` type is
`multipart`; anything else is `raw`. A range that admits JSON, `*/*` or
`application/*`, is `json` sent as `application/json`, unless its schema is
`format: binary` or `type: file`, or has a `contentMediaType`, and is not
encoded text; then it is a binary `raw` body sent as
`application/octet-stream`. A `+json` range is sent as `application/json`,
and `multipart/*` as `multipart/form-data`.

**Binary.** A schema with `format: byte` or a `contentEncoding` is encoded
text, and never bytes. Otherwise a `raw` body is bytes when its schema is
absent or constrains nothing, is `format: binary` or Swagger's `type: file`,
or has a `contentMediaType`, and also when its media type is not text. The
text media types are `text/*`, `application/xml`, and every `+xml` type. A
field is binary when its schema, or for a list its items' schema, is
`format: binary` or `type: file`, or has a `contentMediaType`, and is not
encoded text. Swagger's `file` is read as `t` reads a type: trimmed, in any
letter case. So is the `file` that makes a `formData` body multipart.

**Arrays.** A Swagger 2 array is joined by its `collectionFormat`: `csv`,
the default, with `,`, `ssv` with a space, `tsv` with a tab, and `pipes` with
`|`, while `multi` sends one field per item. An OpenAPI 3 form array follows
its `encoding` entry: `style: form`, the default, repeats unless
`explode: false` joins it with `,`, and `spaceDelimited` and `pipeDelimited`
join with a space and `|` unless `explode: true` repeats them. A multipart
array always sends one part per item, and so does an array of binary items,
whatever its `collectionFormat` or `encoding` says.

**Choice.** JSON comes first whenever it is offered, `application/json`
before the other JSON types, then `multipart`, `form`, and `raw`. Within a
kind, the order is code point order of the media type. The first is `rb`,
and the rest are its `alternatives`. Two media types sent as the same one,
such as `*/*` beside `application/json`, are one.

**Correction.** `body.media` on the operation's entry in `guide.aontu` names
the media type to send, and `response.media` the one to ask for. A declared media type, a range such as `multipart/*`
included, is chosen with its own schema.
An undeclared one is classified from the media type alone, so an undeclared
raw type is binary, and an operation that declares no body gains one.
An entry corrects its own operation alone, even where two operations share a
path and method. A `PATCH` promoted to `update` is corrected by its `patch`
entry.

Each rule is a row in
[`test/request-body.tsv`](../../test/request-body.tsv),
[`test/response-body.tsv`](../../test/response-body.tsv) or
[`test/body-guide.tsv`](../../test/body-guide.tsv). One point of
each kind:

```jsonic
# POST /repos/{owner}/{repo}/releases/{release_id}/assets
rb: { kind: raw, media: "application/octet-stream", binary: true }

# POST /markdown/raw, text in either media type
rb: { kind: raw, media: "text/plain", alternatives: [ { kind: raw, media: "text/x-markdown" } ] }

# A file and a caption
rb: { kind: multipart, media: "multipart/form-data", fields: [
  { name: caption }
  { name: image, binary: true, media: "image/png" }
] }

# An address and the topics it subscribes to
rb: { kind: form, media: "application/x-www-form-urlencoded", fields: [
  { name: email }
  { name: topics, list: true }
] }

# JSON, sent as before, with XML accepted too
rb: { kind: json, media: "application/json", alternatives: [ { kind: raw, media: "application/xml" } ] }

# GET /pet/findByStatus answers JSON first, and XML beside it
rs: { kind: json, media: "application/json", alternatives: [ { kind: raw, media: "application/xml" } ] }

# GET /octocat answers no JSON at all
rs: { kind: raw, media: "application/octocat-stream", binary: true }
```

### Request body fields

An entity's `fields` merge every operation's request and response
properties into one field per name, so a field cannot say whether a request
sends it. `bf` says so for one point: the names of the properties its JSON
request body declares, named as the entity's fields are, in code point
order, each once. For a GraphQL point it names the fields of the input object
that is the whole request, but for each that another variable of the document
takes, as `customerNeedUpdate(id:, input:)` does with the input's own `id`.

The body is the one a point's fields are read from: the media type
`body.media` names in `guide.aontu`, else the one the body step prefers.
Only a JSON body has `bf`. A Swagger 2 `body` parameter is that body, as an
OpenAPI 3 request body is. Its properties include those of every `allOf`,
`oneOf` and `anyOf` member, so a body that may be one of several objects
names the properties of each. A wrapped body, whose `t.req` sends the record
under one key, names the record's properties. A JSON array has no
properties, so an array body names the field its `t.req` sends the array
from. The names need not be fields of the entity: an action's body holds the
verb's arguments and a `QUERY` body a filter, and neither gives the entity a
field.

| the point | `bf` |
|-----------|------|
| sends a JSON body that declares properties | their names, less the read-only ones |
| sends a JSON body that declares none: an empty or free-form object, a map, a scalar, an array sent whole, a body with no schema, or one whose properties are all read-only | `false` |
| declares a request body with no content | `false` |
| declares no request body, while `guide.aontu` names a JSON `body.media` for it | `false` |
| sends a body that is not JSON | absent, since `rb` says how it is sent |
| declares no request body, and the guide names no JSON media for it | absent, and the point carries `nb` where its method may carry a body |
| is a GraphQL point with an input object that is the whole request | the fields of that object |
| is any other GraphQL point | absent, since its arguments are all that a call gives |

A body that declares nothing is `false` rather than an empty list because
aontu resolves an optional key holding an empty list to no key at all. An
absent `bf` records nothing, which is also what a model from an earlier
apidef says, so a generator falls back to its own rule there.

`bf` leaves out each property the request body itself marks `readOnly`, in
any of its members, since a client never sends one. An update whose body
reuses the response schema leaves out that schema's read-only `version`,
while an update whose own body declares `version` writable lists it, though
the load response marks it read-only and the entity's field carries `ro`.
So `bf` alone says what a point sends, and a field's merged `ro` matters only
for a point without `bf`.

Each case is a row in
[`test/body-fields.tsv`](../../test/body-fields.tsv). From the
`petstore` and `solar` definitions:

```jsonic
# POST /pet, a Swagger 2 body parameter of the Pet schema
bf: [ category, id, name, photoUrls, status, tags ]

# POST /user/createWithArray, an array of users sent from one field
bf: [ users ]

# POST /api/planet/{planet_id}/terraform, an action's arguments
bf: [ start, stop ]
```

### What a request body requires

`br` says which of the names in `bf` the point's own body requires, in the
same form. The `req` a field records for an operation cannot say so, because
it holds for all of the operation's bodies together. In the `petstore`
definition, `POST /pet` requires `name` and `photoUrls`. `POST /pet/{petId}`
belongs to the same `create` and requires neither, so the field `name` has
`op: create: req: false`, and only the points tell the two apart.

| the point's body | `br` |
|------------------|------|
| requires some of the names in `bf` | those names |
| requires none of them | `false` |
| has no `bf`, or `bf: false` | absent |

A property is required where the schema, or any member of its `allOf`, lists
it in `required`. A body that may be one of several objects requires what
each of them does, and so does one whose `oneOf` or `anyOf` members only list
names in `required`. The field an array body is sent from is required when the
definition marks the body itself `required`. For an object the schema alone
decides, since a body sent without such a property is invalid even where the
body as a whole is optional. An action's arguments and a `QUERY` filter have
their `br` too. A field of a GraphQL input object is required where its type
is not null and the schema gives it no default.

A `form` or `multipart` body has no `bf`, and marks each field it requires
with `required: true` in `rb.fields`. A model from an earlier apidef carries
neither, so an absent `br` says nothing.
[`test/body-requires.tsv`](../../test/body-requires.tsv) pins each case in
both builds.

```jsonic
# POST /pet
bf: [ category, id, name, photoUrls, status, tags ]
br: [ name, photoUrls ]
```

### `ModelBinary`

`bn` is optional metadata about the file a point moves, so a consumer that
ignores it loses nothing it had. A point carries it only when at least one
fact is known. `field`, `head`, and `max` belong to an action point whose
`rb` or `rs` is a binary `raw` body, and whose action's guide entry holds an
active `binary`. `link` belongs to any point whose answer hands out a link
to a file.

| field | type | meaning |
|-------|------|---------|
| `field` | `string?` | the entity field that describes the file, such as a record of its size |
| `head` | `boolean?` | `true` when a `HEAD` is declared on the route; on the `GET` point only |
| `max` | `number?` | the largest size in bytes the definition allows the file |
| `link` | `ModelLink[]?` | the [links to a file](#modellink) the point's answer hands out, in the order of their `url` |

`field` is by default the property of the entity's record schema named for
the action, unless that property is itself bytes. `head` comes from the
route's `HEAD`, which never reaches `op`. `max` is the smallest bound the
definition declares beside a binary body of the route, in either direction:
a binary schema's `maxLength`, or the `maximum` of a `Content-Length` header
the request or a success response declares. The guide sets or refuses each,
as [File slots](./guide.md#file-slots) describes.
`test/file-point.tsv` pins each case in both ports.

```jsonic
# GET /tracks/{track_id}/audio, with a HEAD on the route
bn: { field: "audio", head: true, max: 4194304 }
# PUT /tracks/{track_id}/audio
bn: { field: "audio", max: 4194304 }
```

### `ModelLink`

An API often keeps its files elsewhere, and answers with the URL to read one
from or write one to. A link says where the answer holds that URL, and where
it says what to send there. Each path is one in the record the point
answers, after `t.res`, so `asset.upload_url` is the `upload_url` of the
record's `asset`.

| field | type | meaning |
|-------|------|---------|
| `url` | `string` | the path of the URL, or `header:` and the name of a response header |
| `slot` | `string` | the file slot whose bytes the link moves, empty for the entity's own file |
| `dir` | `'read' \| 'write'` | whether the link gives the bytes or takes them |
| `expires` | `string?` | the path of the link's expiry: when it ends, or how many seconds it lasts |
| `method` | `string?` | the path of the HTTP method to send |
| `headers` | `string \| object`, optional | the path of the headers to send, or the path of each header by its name |
| `fields` | `string?` | the path of the form fields to send before the file |
| `digest` | `string?` | the path of a SHA-256 or SHA-512 of the bytes the link gives |
| `session` | `string?` | the dialect of the upload session the URL opens, such as `graph` |
| `origins` | `string[]?` | the origins, besides the API's own, where the URL takes the API's credential |
| `send` | `{ method?, headers?, file? }` | what every upload to the URL sends where no answer says it: the HTTP method, the value of each header by its name, and the name of the form field that holds the file |
| `complete` | `{ op, action?, fields? }` | the entity's operation to call once the file has arrived, with its `$action`, and the path of each argument's value by the argument's name |
| `media` | `string?` | the media type of the file, for a slot that no operation declares |

A URL is a secret of its own: whoever holds it can read or write the file
until it expires. The API's credential goes with it to the API's own origins
and those `origins` lists, and to no other.

The guide sets or refuses each fact, as
[Links to a file](./guide.md#links-to-a-file) describes, and a link it
leaves switched off is not listed. A definition says nothing of the last
four, so a link has them only where the guide states them. `complete` has the
model's names, which can differ from the guide's.

```jsonic
# GET /reports/{report_id}
bn: { link: [ { url: "download_url", slot: "", dir: "read", expires: "expires_at" } ] }
# POST /reports/{report_id}/upload_url
bn: { link: [ { url: "url", slot: "", dir: "write", expires: "expires_in", method: "method", headers: "headers" } ] }
# The same, where the API waits to be told that the file has arrived
bn: { link: [ { url: "url", slot: "", dir: "write", complete: { op: "create", action: "upload_done", fields: { upload_id: "id" } } } ] }
```

### `ModelServer`

`sv` lists the servers an OpenAPI 3 operation declares in its own
`servers`, in the order the definition lists them. An operation that
declares none takes the servers its path item declares, so the operation's
list replaces the path item's. A list counts only when it holds a server
with a URL: an empty list, or one whose servers all lack a URL, leaves the
path item's list in force. A point whose operation and path item declare
no server has no `sv`: its operation takes the servers in
[`info.servers`](#infoservers).

| field | type | meaning |
|-------|------|---------|
| `url` | `string` | the server URL, each variable that has a `default` replaced by it |
| `template` | `string?` | the server URL before any variable took its `default`; present only where one changed `url` |
| `description` | `string?` | what the server is for |
| `variables` | `object?` | the server's variables by name, as the definition declares them, `default` and `enum` included |

A URL is trimmed, and a variable in Postman's double braces is made single
and declared, as in `info.servers`. Each variable whose `default` is a
string other than empty then takes that value in the URL. Last, `https://`
is added where the URL names no scheme, is not a path, and does not begin
with a variable, so `{origin}/files`, whose `origin` defaults to
`files.example.com`, reads `https://files.example.com/files`. That URL is
the one the definition gives the operation, and `variables` keeps the
declaration for a caller that picks another value. A number or a boolean
in a server is written as a string, as in `info.servers`.

Where a default changed the URL, `template` keeps the URL as it was before
that step: trimmed, in single braces, and with `https://` added on the same
terms. A caller that picks another value fills `template`, then adds
`https://` where the result names no scheme and is not a path, as
`{origin}/files` needs. Where no default changed the URL, there is no
`template`, and `url` is the one to fill.

A variable with no `default`, or an empty one, stays in braces, and a
warning names the server URL, the operation or path that declares it, and
each such variable. A path item's server warns once, however many of its
operations take it.

A Swagger 2 definition declares servers neither for an operation nor for a
path, so its points have no `sv`, and its one server is in `info.servers`,
from `host`, `basePath` and `schemes`. A GraphQL point has none either.
The guide has no entry that sets or changes `sv`.

Each case is a row in
[`test/point-servers.tsv`](../../test/point-servers.tsv).
[`ts/test/point-servers.test.ts`](../../ts/test/point-servers.test.ts)
builds a whole definition that declares servers at both levels, and a
Swagger 2 definition. From the row that declares an upload server as Box's
definition does:

```jsonic
# POST /files/content, whose server is https://{box-upload-server}/api/2.0
sv: [ {
  url: "https://upload.box.com/api/2.0"
  template: "https://{box-upload-server}/api/2.0"
  description: "Server for file uploads"
  variables: { "box-upload-server": { default: "upload.box.com", description: "The upload host." } }
} ]
```

### `ModelSession`

An entity whose append speaks a resumable upload dialect is a transfer
session. The append moves the bytes; the dialect's runtime sends its own
headers, so they leave the arguments of its point (`a: false`) and its `q.exist`.

| field | type | meaning |
|-------|------|---------|
| `dialect` | `string` | the wire dialect: `tus` for tus 1.0.0, `ietf` for the IETF draft "Resumable Uploads for HTTP", `parts` for an [upload in parts](#sessions-in-parts) |
| `append` | `string` | the operation whose point appends bytes; a session in parts has none |
| `offset` | `string?` | the operation that reads the session's record, and with it the offset to resume from |
| `slot` | `{ entity, action }?` | the file slot the session fills; only the guide says this |

A `PATCH` is an append when its request body and header arguments both name
one dialect: `application/offset+octet-stream` with an `Upload-Offset`
header for tus, or `application/partial-upload` with an `Upload-Complete`
header for the IETF draft. The media type alone makes a session the guide
writes switched off. The headers a dialect sends itself are, for tus,
`Tus-Resumable`, `Upload-Offset`, `Upload-Length`, `Upload-Defer-Length`,
`Upload-Metadata`, `Upload-Checksum` and `Upload-Concat`, and for the IETF
draft, `Upload-Complete`, `Upload-Incomplete`, `Upload-Offset`,
`Upload-Length`, `Upload-Limit` and `Upload-Draft-Interop-Version`.
`test/session.tsv` pins each case in both ports.

```jsonic
# PATCH /uploads/{upload_id}: application/offset+octet-stream, Upload-Offset
session: { dialect: "tus", append: "update", offset: "load" }
```

#### Sessions in parts

A session of the dialect `parts` sends a file as several operations and then
completes it with another. In place of `append` and `offset` it has:

| field | type | meaning |
|-------|------|---------|
| `part` | `ModelSessionOp`, with `first?` | the operation that takes one part, or whose point has a `write` [link](#modellink) that takes it; `first` is the number of the first part where that is not 1 |
| `complete` | `ModelSessionOp?`, with `list?` and `item?` | the operation that completes the upload; without one, the last part does |
| `abort` | `ModelSessionOp?` | the operation that abandons the upload |
| `held` | `ModelSessionOp?` | the operation that lists the parts the API holds |
| `size` | `{ part?, total?, min?, max?, multiple?, count? }` | the size of a part, and how many parts there can be |

A `ModelSessionOp` is `{ entity?, op, action?, fields? }`: the entity that has
the operation, where that is not the session's own; the operation, and its
`$action`; and the value of each argument. The names are the model's, which can
differ from the guide's: an entity without a plain `update` has its `patch`
under that name. A value is a path or, in braces, one that is computed for each
request, and [Uploads in parts](./guide.md#uploads-in-parts) lists them with
what `list`, `item`, and each key of `size` mean. The arguments that have such
a value stay in the point's `g` and `q.exist`, so the operation can also be
called by itself.

A path in `fields` or `size` is one in the record that opening the session
answers. Where a path is not in it, a runtime loads the session, once, and
reads the path from that record. Where `complete` names another entity, what it
answers is a record of that entity, not of the session's.

```jsonic
# PUT /files/upload_sessions/{upload_session_id}, and POST .../commit
session: {
  dialect: "parts"
  part: { op: "update", fields: { "content-range": "{range}", digest: "sha={sha1}" } }
  complete: { op: "create", action: "commit", fields: { digest: "sha={sha1}" }, list: "parts" }
  abort: { op: "remove" }
  held: { entity: "part", op: "list", fields: { upload_session_id: "id" } }
  size: { part: "part_size" }
}
# POST /uploads/{upload_id}/parts, which answers an id, and POST .../complete
session: {
  dialect: "parts"
  part: { entity: "upload_part", op: "create", fields: { upload_id: "id" } }
  complete: { op: "create", action: "complete", list: "part_ids", item: "id" }
  abort: { op: "create", action: "cancel" }
}
# POST /multipart/{multipart_id}/part/{part_number}, which hands out a link, and
# POST .../complete, which answers the episode that the file belongs to
session: {
  dialect: "parts"
  part: { entity: "part", op: "create", fields: { multipart_id: "id", id: "{number}" } }
  complete: {
    entity: "episode", op: "create", fields: { multipart_id: "id" }
    list: "parts", item: { part_number: "{number}", etag: "header:etag" }
  }
  abort: { op: "remove" }
  held: { entity: "part", op: "list", fields: { multipart_id: "id" } }
  size: { part: "part_size" }
}
```

## `ModelArea`

An area is a fixed path segment that groups entities and is no entity's
collection: `issuing` in `/v1/issuing/cards`, and `code-scanning` in
`/repos/{owner}/{repo}/code-scanning/alerts`. `main.kit.area` holds the
areas by name, and an entity's `relations.area` names the one it sits in.

| field | type | meaning |
|-------|------|---------|
| `name` | `string` | the segment in snake case, matching its map key: `code_scanning` |
| `segment` | `string` | the path segment the area is read from: `code-scanning` |

A path's candidates are its literals before the entity's own segment and
after the last literal that names an active entity, outermost first.
Three kinds of literal are no candidate:

- A literal of the leading run, wherever in a path it stands. The run is
  read one position at a time from the first segment. An active entity
  votes for a literal that one of its paths holds at that position, before
  the path's own segment and after exactly the run so far. A literal with
  the votes of more than half of the definition's active entities joins
  the run, the first in code point order when two have them, and the run
  ends at the first position where none has. So `v1` is no area where
  most entities' paths open `/v1/`.
- A version. `v1`, `v2.1`, `1`, `v1beta1`, `2026-09` and `2027-03-beta`
  are versions, and `3DS`, `3dsecure` and `oauth2` are not
  ([`test/relation-version.tsv`](../../test/relation-version.tsv)).
- A literal whose snake-case form holds anything but letters, digits and
  underscores, such as `.well-known`, which no model key can spell.

An entity's area is read from the paths that end at its own segment, with
no literal after it, or from all of its paths when none ends there. It is
the first candidate of the first of those paths that every one of them
also holds, and an entity with no such candidate has no area. So a
`settlement` with `/v1/issuing/settlements/{id}` and
`/v1/test_helpers/issuing/settlements` sits in `issuing`, and a `token`
with `/v1/issuing/tokens/{id}` and `/v1/tokens` sits in none.

`main.kit.area` holds every area some entity links to, an area of one
entity included, and no other. A definition with no area has no `area`
collection in `result.apimodel`. Two segments with one snake-case form
are one area, which keeps the spelling that is first in code point order.
Each case is a row in
[`test/relation-area.tsv`](../../test/relation-area.tsv) or
[`test/relation-path.tsv`](../../test/relation-path.tsv).

The areas are written to `area/<outprefix>area.aontu`, and the entity
index includes that file as its last line when there is one:

```jsonic
# Areas

main: kit: area: {
  code_scanning: { segment: "code-scanning" }
  issuing: { segment: "issuing" }
}
```

## `ModelEntityFlow`

A flow is an ordered, assertable exercise of an entity.

| field | type | meaning |
|-------|------|---------|
| `name` / `key$` | `string` | flow name (e.g. `BasicPlanetFlow`) |
| `entity` | `string` | the entity it exercises |
| `kind` | `string` | `'basic'` for the generated CRUD round-trip, `'file'` for the file round-trip |
| `param` | `object` | flow-level parameters |
| `step` | `ModelEntityFlowStep[]` | the ordered steps |
| `active` | `boolean` | included in output |

### `ModelEntityFlowStep`

Flow steps use `%flow-step`, declared in `main.kit.type`. All step attributes
but `f` are required; `a` defaults to `true`.

| field | type | meaning |
|-------|------|---------|
| `o` | `string` | the operation to invoke |
| `i` | `object` | inputs supplied to the op |
| `d` | `object` | the record data for create/update |
| `m` | `object` | which instance the step addresses |
| `v` | `array` | assertions to run afterward (e.g. `ItemExists`, `TextFieldMark`) |
| `s` | `array` | mutation specs applied during the step |
| `a` | `boolean` | included in output |
| `f` | `ModelFlowFile[]?` | the content a file flow's step moves |

A basic flow writes its steps in this order, each only where the entity has
the operation: `create`, `list`, `update`, `patch`, `load`, `remove`, and a
closing `list`. The `remove` step and the closing `list` also need a
`create`. The `patch` step mirrors the `update` step: the route's parameters
go in `d`, all but the one that names the record, and it writes the same
mark, with the suffix `_pt0` where the update has `_up0`. An entity keeps a `patch` operation only beside an
`update` with a plain point. Otherwise its `PATCH` becomes `update`. The
routes of `ts/test/def/patch-flow-def.json` take both methods, and their
flows carry both steps.

The update and patch steps each name the field they mark in `i.textfield`. A
live test writes the mark into it and reads it back. It is a string field,
`` `$STRING` `` alone or with `` `$NULL` ``, that the body of the step's point
takes as a text. The answers of that operation and of the `load` hold it too,
where the definition says what they hold. Where several points without an
action take the record's `id`, all this holds for each of them. These fields
are never marked:

- one with an `enum`, a `const`, a `format`, or a `pattern`, or with a
  `maxLength` that leaves no room for the mark
- one that a client may not send
- a parameter of that operation
- one that holds the record's identity: `id`, the identity's `field`, a
  composite part, or the record field a part is read from
- one with a name such as `password`, `access_token`, or `api_key`, which a
  server doesn't give back

Of the others, the step takes the first in this list, and without one of these
names the first by name: `description`, `summary`, `title`, `subtitle`, `note`,
`comment`, `message`, `text`, `body`, `content`, `label`, `name`. Without any
field left the step marks none. `test/flow-mark.tsv`, `test/flow-textfield.tsv`,
and `test/flow-step.tsv` pin each case, and `ts/test/flow-step.json` pins every
step whole.

A basic flow sets `a: false` on a step whose point sends or answers a body
that is not JSON, such as a raw, multipart, or form body. The step reads the
point its call reaches, the last point with no action. When the create step
is off, the remove step is off too, so a flow never removes a record it did
not create, and the list after the remove is off whenever the remove is. The
load step checks no mark when the update or patch step is off and neither is
on.

### File flows

An entity whose operations move bytes or a text body gets a second flow,
`File<Name>Flow`, with `kind: 'file'`, beside its basic flow. The basic flow
keeps its steps as they were, so a generator that reads only
`Basic<Name>Flow` produces the same tests from a model with file flows as from
one without. A session entity, one with `session`, gets no file flow: its
append belongs to its dialect. For a session in parts, the flows leave out only
the operation that takes a part, so an entity's other files keep theirs.

Content travels three ways:

| `via` | where the content goes | `action` and `field` |
|-------|------------------------|----------------------|
| `slot` | a binary slot's handle: a point whose `rs` or `rb` is raw and binary | `action` names the slot, empty for the unnamed slot |
| `field` | a field of a multipart or form request body that the model marks binary | `action` names the point's action, empty for the plain point; `field` names the field |
| `body` | the raw body of the operation: text, as `$body`, or bytes the plain point sends where the entity has no unnamed slot | `action` names the point's action, empty for the plain point |

Slots follow the rule a generator applies: an action whose `load` point
answers raw bytes is read by `load`, and the first of its `update`, `patch` and
`create` points that sends raw bytes writes it. The plain `load` answering
bytes makes the unnamed slot, and only then does a plain point that sends
bytes write it. A text read is a `load`, and its write is the first of the same
three operations.

A file flow writes its steps in this order:

1. `create`, on the plain point. A multipart or form body there sends each
   binary field, and a raw body there sends its own content, even where a
   later `update` or `patch` is the slot's or body's writer. The step is off
   when the create answers anything but JSON, and when the entity's only
   create is an action: its content keeps that action, and the step stays in
   the flow, switched off.
2. A read of each slot a binary field of that create names, and of the slot
   or body the create wrote.
3. Each other `create`, `update` or `patch` point with a binary field of a
   multipart or form body, followed by a read of each slot a field names.
4. For each slot, by action, then for each body, by action: the write, then
   the read.
5. `remove`, when the entity has both `remove` and `create`, and on only when
   the create step is.

A step that writes is on only when the flow's own create made the record. A
read compares with the content the flow wrote before it. Where nothing was
written, such as a read-only slot or a derived text body, the read has no
`size` and checks only that content arrives, with a positive length. Every
step fills `m` the way its own operation names a record: a `create` keeps
the parent parameters of its collection, and the rest read the last path
parameter as the record's own. `i.suffix` is `_tf` followed by the step's
position among the transfers.

### `ModelFlowFile`

| field | type | meaning |
|-------|------|---------|
| `via` | `'slot' \| 'field' \| 'body'` | how the content travels |
| `action` | `string` | the slot or the point's action, empty for the plain point |
| `field` | `string?` | the multipart or form field holding the bytes |
| `dir` | `'put' \| 'get'` | whether the step sends the content or reads it |
| `content` | `'bytes' \| 'text'` | the rule that generates the content |
| `size` | `number?` | the length of the content |
| `seed` | `number?` | the seed of the content |

The model never carries content: a step describes it by `size` and `seed`,
and a generator computes it. The content at position `i`, counting from zero,
is built from

```text
k = (seed + 7 * floor(i / 2)) mod n
```

For `bytes`, `n` is 256 and the byte is `k`. For `text`, `n` is 96 and the
character is the code point `32 + k`, or a line feed where `k` is 95, so text
is printable ASCII and line feeds. Each value appears twice in a row, and every
value appears within 512 bytes or 192 characters. A write sends 512 bytes or
192 characters, or the point's `bn.max` when that is smaller, and a write of
nothing is off. Each write in a flow takes the next seed, starting at 1. At
full length the bytes hold `00 00`, `FF FF`, a carriage return pair, a line feed pair, a
quote pair, and a hyphen pair, and the text holds a line feed pair, a quote
pair, and a hyphen pair. `test/flow-file-content.tsv` pins the rule and
`test/flow-file-step.tsv` pins the steps, in both ports.

The guide switches a file step as it switches a basic one: a path or an
operation that is off reaches no flow. The model switches a whole file flow
off with `main: kit: flow: File<Name>Flow: active: false`.

```jsonic
# show: PUT and GET /api/show/{show_id}/artwork, image/png bytes;
# GET /api/show/{show_id}/feed, application/rss+xml text
flow: FileShowFlow: {
  entity: show, kind: file
  step: [
    { o: create, i: { ref: show_ref01 } }
    { o: update, m: { id: show01 }, i: { ref: show_ref01, suffix: _tf0 }
      f: [ { via: slot, action: artwork, dir: put, content: bytes, size: 512, seed: 1 } ] }
    { o: load, m: { id: show01 }, i: { ref: show_ref01, suffix: _tf1 }
      f: [ { via: slot, action: artwork, dir: get, content: bytes, size: 512, seed: 1 } ] }
    { o: load, m: { id: show01 }, i: { ref: show_ref01, suffix: _tf2 }
      f: [ { via: body, action: feed, dir: get, content: text } ] }
    { o: remove, m: { id: show01 }, i: { ref: show_ref01, suffix: _rm0 } }
  ]
}
```

## Worked example (abridged)

The solar `planet` entity:

```jsonic
entity: planet: {
  name: planet
  id: { field: id, name: id }
  fields: {
    id:       { n: id, h: Id, r: false, t: `$STRING`, a: true }
    name:     { n: name, h: Name, r: false, t: `$STRING`, a: true }
    diameter: { n: diameter, h: Diameter, r: false, t: `$NUMBER`, a: true }
  }
  op: {
    list: { name: list, points: [ {
      m: GET, o: "/api/planet"
      s: [ { lit: api } { lit: planet } ]
      g: { params: [] }
      q: {}
      t: { req: `reqdata`, res: `body` }
      a: true
    } ] }
    load: { name: load, points: [ {
      m: GET, o: "/api/planet/{planet_id}"
      s: [ { lit: api } { lit: planet } { var: id } ]
      r: { param: { planet_id: id } }
      g: { params: [ { k: param, n: id, or: planet_id, r: true, t: `$STRING`, a: true } ] }
      q: { exist: [ id ] }
      t: { req: `reqdata`, res: `body` }
      a: true
    } ] }
    # create / update / remove …
  }
}
```

A corresponding flow:

```jsonic
flow: BasicPlanetFlow: {
  entity: planet, kind: basic
  step: [
    { o: create, i: { id: planet_n01 }, d: { id: planet_n01 } }
    { o: list,   v: [ { apply: ItemExists, spec: { id: planet_n01 } } ] }
    { o: update, i: { id: planet_n01 }, s: [ { apply: TextFieldMark, def: { mark: Mark01-planet_n01 } } ] }
    { o: load,   m: { id: planet_n01 }, v: [ { apply: TextFieldMark, def: { mark: Mark01-planet_n01 } } ] }
    { o: remove, m: { id: planet_n01 } }
    { o: list,   v: [ { apply: ItemNotExists, def: { id: planet_n01 } } ] }
  ]
}
```

## Operation contracts

Each operation point can carry `co: { version: 2, id, source }`.
The identifier is the method and original path; `source` is `openapi3`,
`swagger2`, or `graphql`. Version 2 identifies the shape without a JSON
payload; version 1 consumers must migrate. Consumers should reject unknown
contract versions.

Contracts contain identity only. Request and response schemas, parameters,
and security details come from the API specification. JSON contract payloads
are no longer generated, including when an older caller passes `contractJson`.
Docgen reads this information directly from the OpenAPI specification.

An operation's `live` guide entry is copied to `point.li`. It provides
input recipes and semantic bindings that the definition cannot express.
GraphQL invocations remain on `point.gq`, and entity fields remain
available independently. The `contract` guide entry can replace request,
response, parameter, or security facts through the resolved capability. It does not add facts to
the point contract.

In TypeScript, `resolvedSpec(result)` or `resolvedSpec(buildctx)` returns the
capability. Call `operation(method, path)` to read merged specification facts
with guide corrections and `factSources` attribution. The Go equivalents are
`ResolvedSpecFrom(result)` and `ResolvedSpec.Operation(method, path)`; the
latter returns facts and an error. Both use the parsed definition and read the
current guide. The capability version remains 1, independently of the point
contract version.

If multiple guide operations correct the same method and path, supply an
entity and operation selector: `{ entity: "item", op: "load" }` in TypeScript,
or `OperationSelector{Entity: "item", Op: "load"}` in Go. An ambiguous lookup
without a selector fails instead of choosing one correction.

See [the contract tests](../../ts/test/contract.test.ts) for identity-only
output and recursive-schema coverage.
