# How to build from a GraphQL schema

apidef reads a GraphQL schema through the same pipeline as an OpenAPI
definition and writes the same model: entities, their operations, and their
fields. The TypeScript package reads one; the Go module reads OpenAPI only.

## Install the parser

`graphql` is an optional peer dependency of `@voxgig/apidef`, at version 16
or later, so a project that has a GraphQL schema installs it:

```sh
npm install --save-dev graphql
```

Without it the build fails, and the error says that the `graphql` package is
required.

## Name the file

apidef takes the kind of a definition from the end of its filename:

| The name ends in | The file holds |
|------------------|----------------|
| `.graphql`, `.graphqls`, or `.gql` | the schema in GraphQL's own language |
| `.graphql.json` | the result of an introspection query, with or without its `data` wrapper |

For a file with any other name, pass `kind: 'GraphQL'` to `makeBuild`.

## Give the endpoint and the credential

A GraphQL schema says neither where the API is nor how a client
authenticates, so the build options do:

```js
const build = await ApiDef.makeBuild({
  folder: '/proj/model',
  outprefix: 'linear-',
  endpoint: 'https://api.linear.app/graphql',
  auth: { name: 'Authorization' },
})
```

`endpoint` is required. `auth` describes one scheme, which the model holds as
an OpenAPI definition's scheme would be held:

| `auth` field | default | meaning |
|--------------|---------|---------|
| `scheme` | `apikey` | the scheme's name in the model |
| `type` | `apiKey` | the scheme's OpenAPI type |
| `in` | `header` | where the credential goes |
| `name` | `Authorization` | the name of that header |
| `prefix` | none | the word before the credential, such as `Bearer` |
| `active` | `true` | `false` says that the API takes no credential |

Without `auth`, the model says nothing about a credential.

You call the build function as for any other definition: see
[Use apidef as a library](./use-as-a-library.md).

## Read the result

A field of the schema's `Query` or `Mutation` type becomes a point under an
operation of an entity, as a path and method of an OpenAPI definition does,
with `k: 'graphql'`. The point's `gq` holds the document that a client sends,
how the arguments of a call fill its variables, and, for a list, how the API
gives its pages. In the Linear API the point of `issueUpdate` holds this, with
the fields that its document selects cut short:

```jsonic
gq: {
  optype: "mutation"
  field: "issueUpdate"
  doc: "mutation IssueUpdate($id: String!, $input: IssueUpdateInput!)
    { issueUpdate(id: $id, input: $input) { issue { id title } success } }"
  vars: [
    { name: "id", from: "id", gqltype: "String!" }
    { name: "input", from: "", gqltype: "IssueUpdateInput!" }
  ]
}
```

The variable `input` reads the whole request, so a call gives the fields of
`IssueUpdateInput` themselves: `client.Issue().update({ id: 'i1', title: 'New' })`.
The point's `bf` names those fields, and `br` the ones that the API requires.
An input object beside other arguments is an argument of its own, as the
`filter` of `issues` is: `client.Issue().list({ filter: { title: { eq: 'New' } } })`.

[The model reference](../reference/model.md#modelarg) describes how `vars`
reads a call's arguments and what `doc` selects.

Several fields can be one operation of an entity and require the same
arguments. In the Linear API `issues` and `issueSearch` both list issues, and
neither requires one. The field that names the entity is the plain `list`,
and `issueSearch` takes the action `search`, after its own word, so a client
reaches it with `$action: 'search'` in the call. [Points with one selector](../reference/model.md#points-with-one-selector)
has the rule, and the build logs each action it gives.
