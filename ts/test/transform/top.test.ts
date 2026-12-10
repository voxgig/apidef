/* Copyright (c) 2024-2026 Voxgig Ltd, MIT License */


import { test, describe } from 'node:test'
import assert from 'node:assert'


import {
  topTransform,
  primaryScheme,
} from '../../dist/transform/top'


import {
  KIT
} from '../../dist/types'


import {
  parse
} from '../../dist/parse'


function makeCtx(def: any): any {
  return {
    apimodel: { main: { [KIT]: {} } },
    def,
    log: { info: () => {}, debug: () => {}, warn: () => {} },
  }
}


describe('transform-top servers[].url scheme normalisation', () => {

  test('passes through already-schemed URLs', async () => {
    const ctx = makeCtx({ info: {}, servers: [{ url: 'https://api.example.com/v1' }] })
    await topTransform(ctx)
    assert.deepStrictEqual(
      ctx.apimodel.main[KIT].info.servers[0].url,
      'https://api.example.com/v1',
    )
  })

  test('prepends https:// when scheme is missing', async () => {
    const ctx = makeCtx({ info: {}, servers: [{ url: 'api.artic.edu/api/v1' }] })
    await topTransform(ctx)
    assert.deepStrictEqual(
      ctx.apimodel.main[KIT].info.servers[0].url,
      'https://api.artic.edu/api/v1',
    )
  })

  test('preserves http:// when explicitly specified', async () => {
    const ctx = makeCtx({ info: {}, servers: [{ url: 'http://insecure.example/x' }] })
    await topTransform(ctx)
    assert.deepStrictEqual(
      ctx.apimodel.main[KIT].info.servers[0].url,
      'http://insecure.example/x',
    )
  })

  test('leaves relative URLs alone', async () => {
    // Relative server URLs (path-only) are valid per OpenAPI and mean
    // "same host as where the spec is served". Adding https:// would
    // turn `/v1` into `https:///v1` which is wrong.
    const ctx = makeCtx({ info: {}, servers: [{ url: '/v1' }] })
    await topTransform(ctx)
    assert.deepStrictEqual(
      ctx.apimodel.main[KIT].info.servers[0].url,
      '/v1',
    )
  })

  test('strips leading slash duplicates when prepending', async () => {
    const ctx = makeCtx({ info: {}, servers: [{ url: '//api.example/v1' }] })
    await topTransform(ctx)
    assert.deepStrictEqual(
      ctx.apimodel.main[KIT].info.servers[0].url,
      'https://api.example/v1',
    )
  })

  test('normalises every entry when multiple servers are listed', async () => {
    const ctx = makeCtx({
      info: {},
      servers: [
        { url: 'api.a/v1' },
        { url: 'https://api.b/v1' },
        { url: 'api.c/v1' },
      ],
    })
    await topTransform(ctx)
    const urls = ctx.apimodel.main[KIT].info.servers.map((s: any) => s.url)
    assert.deepStrictEqual(urls, [
      'https://api.a/v1',
      'https://api.b/v1',
      'https://api.c/v1',
    ])
  })

})


describe('transform-top security', () => {

  const CF_SCHEMES = {
    api_email: { type: 'apiKey', in: 'header', name: 'X-Auth-Email' },
    api_key: { type: 'apiKey', in: 'header', name: 'X-Auth-Key' },
    api_token: { type: 'http', scheme: 'bearer' },
  }

  test('the primary leads a first entry needing a scheme set', async () => {
    const ctx = makeCtx({
      info: {},
      security: [{ api_email: [], api_key: [] }, { api_token: [] }],
      paths: { '/zones': { get: {} } },
      components: { securitySchemes: CF_SCHEMES },
    })
    await topTransform(ctx)
    const info = ctx.apimodel.main[KIT].info
    assert.deepStrictEqual(info.requirement, [['api_token'], ['api_email', 'api_key']])
    assert.deepStrictEqual(
      info.requirement[1].map((name: string) => info.scheme[name].name),
      ['X-Auth-Email', 'X-Auth-Key'])
    const token = info.scheme.api_token
    assert.deepStrictEqual(
      [token.http, token.in, token.name, token.prefix],
      ['bearer', 'header', 'Authorization', 'Bearer'])
    assert.strictEqual(primaryScheme(ctx.def), 'api_token')
  })

  test('the scheme every operation names first outranks the definition', async () => {
    const ops = { security: [{ api_token: [] }, { api_email: [], api_key: [] }] }
    const ctx = makeCtx({
      info: {},
      security: [{ api_email: [] }],
      paths: { '/zones': { get: ops, post: ops } },
      components: { securitySchemes: CF_SCHEMES },
    })
    await topTransform(ctx)
    const info = ctx.apimodel.main[KIT].info
    assert.deepStrictEqual(info.requirement, [['api_token'], ['api_email', 'api_key']])
    assert.deepStrictEqual(Object.keys(info.scheme).sort(), ['api_email', 'api_key', 'api_token'])
    assert.strictEqual(primaryScheme(ctx.def), 'api_token')
  })

  test('a declared scheme no operation applies is still the credential', async () => {
    const ctx = makeCtx({
      info: {},
      paths: { '/api/gettext': { get: {} } },
      components: {
        securitySchemes: {
          ApiKeyAuth: { type: 'apiKey', in: 'query', name: 'apikey' },
          SubscriberAuth: { type: 'http', scheme: 'basic' },
        },
      },
    })
    await topTransform(ctx)
    const info = ctx.apimodel.main[KIT].info
    assert.strictEqual(info.auth, undefined)
    assert.deepStrictEqual(info.scheme, {
      ApiKeyAuth: { type: 'apiKey', in: 'query', name: 'apikey', prefix: '' },
    })
    assert.deepStrictEqual(info.requirement, [['ApiKeyAuth']])
  })

  test('a definition declaring no auth is public', async () => {
    const ctx = makeCtx({ info: {}, paths: { '/x': { get: {} } } })
    await topTransform(ctx)
    const info = ctx.apimodel.main[KIT].info
    assert.strictEqual(info.auth, false)
    assert.strictEqual(info.scheme, undefined)
    assert.strictEqual(info.requirement, undefined)
  })

  test('the token exchange sits on the scheme it is for', async () => {
    const def = {
      info: { title: 'T' },
      security: [{ bearerAuth: [] }],
      paths: {
        '/auth/token': {
          post: {
            security: [],
            responses: {
              200: {
                content: {
                  'application/json': {
                    schema: { type: 'object', properties: { access_token: { type: 'string' } } },
                  },
                },
              },
            },
          },
        },
      },
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
    }
    const ctx = makeCtx(def)
    await topTransform(ctx)
    assert.deepStrictEqual(ctx.apimodel.main[KIT].info.scheme, {
      bearerAuth: {
        type: 'http', http: 'bearer', in: 'header', name: 'Authorization', prefix: 'Bearer',
        exchange: { path: 'auth/token', method: 'POST', response: 'access_token' },
      },
    })
    assert.deepStrictEqual(Object.keys(def.info), ['title'])
  })

  const clientCredentials = (tokenUrl: string, scopes?: any, named: string[] = []) => ({
    info: { title: 'T' },
    servers: [{ url: 'https://api.example.com/v1' }],
    security: [{ oauth: named }],
    paths: {
      '/items': { get: { responses: { 200: { description: 'ok' } } } },
      '/auth/token': {
        post: {
          security: [],
          responses: {
            200: {
              content: {
                'application/json': {
                  schema: { type: 'object', properties: { access_token: { type: 'string' } } },
                },
              },
            },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        oauth: {
          type: 'oauth2',
          flows: {
            authorizationCode: {
              authorizationUrl: 'https://api.example.com/authorize',
              tokenUrl: 'https://api.example.com/code-token',
              scopes: { admin: 'Administer' },
            },
            clientCredentials: { tokenUrl, scopes },
          },
        },
      },
    },
  })

  test('a declared client-credentials flow outranks a token endpoint', async () => {
    const ctx = makeCtx(clientCredentials(
      'https://api.example.com/v1/oauth/token', { write: 'Write items', read: 'Read items' },
      ['write', 'read']))
    await topTransform(ctx)
    assert.deepStrictEqual(ctx.apimodel.main[KIT].info.scheme, {
      oauth: {
        type: 'oauth2', in: 'header', name: 'Authorization', prefix: 'Bearer',
        exchange: {
          grant: 'client_credentials', method: 'POST', response: 'access_token',
          scope: 'read write', path: 'oauth/token',
        },
      },
    })
  })

  test('an operation the guide switches off still names scopes for the exchange', async () => {
    const def: any = clientCredentials(
      'https://api.example.com/v1/oauth/token', { read: 'Read', admin: 'Administer' }, ['read'])
    def.paths['/admin'] = {
      get: { security: [{ oauth: ['admin'] }], responses: { 200: { description: 'ok' } } },
    }
    const ctx = makeCtx(def)
    ctx.guide = {
      entity: {
        admin: {
          name: 'admin', orig: 'admin', active: false,
          path: { '/admin': { op: { load: { method: 'GET' } } } },
        },
      },
    }
    await topTransform(ctx)
    assert.strictEqual(ctx.apimodel.main[KIT].info.scheme.oauth.exchange.scope, 'admin read')
  })

  test('a token URL outside the server URL is kept whole', async () => {
    const ctx = makeCtx(clientCredentials('https://auth.example.com/oauth/token'))
    await topTransform(ctx)
    assert.deepStrictEqual(ctx.apimodel.main[KIT].info.scheme.oauth.exchange, {
      grant: 'client_credentials', method: 'POST', response: 'access_token',
      url: 'https://auth.example.com/oauth/token',
    })
  })

  test('the fallback is the first scheme the parsed source declares', async () => {
    const def = await parse('OpenAPI', JSON.stringify({
      openapi: '3.0.0', info: { title: 't', version: '1' },
      paths: { '/x': { get: { responses: { 200: { description: 'ok' } } } } },
      components: {
        securitySchemes: {
          zeta: { type: 'http', scheme: 'bearer' },
          alpha: { type: 'apiKey', in: 'query', name: 'k' },
        },
      },
    }), { file: 'order.json' })
    const ctx = makeCtx(def)
    await topTransform(ctx)
    assert.deepStrictEqual(ctx.apimodel.main[KIT].info.requirement, [['zeta']])
  })

  const graphqlInfo = async (auth?: any) => {
    const ctx = makeCtx({
      graphql: true, info: { title: 'G' }, servers: [{ url: 'https://g.example/graphql' }],
    })
    if (undefined !== auth) ctx.opts = { auth }
    await topTransform(ctx)
    return ctx.apimodel.main[KIT].info
  }

  test('a GraphQL schema leaves auth unset without the auth option', async () => {
    const info = await graphqlInfo()
    assert.strictEqual(info.auth, undefined)
    assert.strictEqual(info.scheme, undefined)
  })

  test('a GraphQL auth option marks the API public or describes its credential', async () => {
    const off = await graphqlInfo({ active: false })
    assert.strictEqual(off.auth, false)
    assert.strictEqual(off.scheme, undefined)

    const on = await graphqlInfo({ name: 'X-Key' })
    assert.strictEqual(on.auth, undefined)
    assert.deepStrictEqual(on.scheme, {
      apikey: { type: 'apiKey', in: 'header', name: 'X-Key', prefix: '' },
    })
    assert.deepStrictEqual(on.requirement, [['apikey']])
  })

})
