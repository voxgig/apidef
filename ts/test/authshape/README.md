# Auth shapes: four public API definitions

Four OpenAPI definitions, one for each way a definition can describe the
credential its operations need, read by `ts/test/authshape.test.ts` and
`go/authshape_test.go` and by nothing else. Each is the public definition of
the matching `voxgig-sdk/<slug>-sdk` repository on GitHub, as published,
unchanged except that `no-scheme.random-fox.json` leaves out the name in its
`info.contact`.

| File | Repository | What the definition says about the credential |
| --- | --- | --- |
| `no-scheme.random-fox.json` | `voxgig-sdk/random-fox-sdk` | It declares no security scheme. |
| `optional-key.agifyio.json` | `voxgig-sdk/agifyio-sdk` | It declares an API key in the query and gives no operation a `security` list. |
| `mixed.ip-intelligence.json` | `voxgig-sdk/ip-intelligence-sdk` | `GET /api/{ip}` lists `{}` beside two keys; `GET /api/usage` requires one key. |
| `all-required.hq-live-sports.json` | `voxgig-sdk/hq-live-sports-sdk` | A bearer token, required by the definition's own `security`. |

Keep them real. Do not trim, edit or hand-write one to suit a test: a shape
these four do not cover gets another public definition beside them, with a
row here naming where it came from.
