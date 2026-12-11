/* Copyright (c) 2024-2025 Voxgig Ltd, MIT License */


import { test, describe } from 'node:test'
import assert from 'node:assert'



import {
  resolvePathList,
} from '../../dist/transform/entity'


describe('transform-entity', () => {

  // resolvePathList is THE path construction site (ADR-003): the split, the
  // rename application and the segment typing happen there and nowhere else.
  test('resolvePathList: paths become typed segments', () => {
    assert.ok(resolvePathList)

    const paths = resolvePathList({
      path: {
        '/foo': {},
        '/bar/{bar}': {},
        '/zed/{f0}/dez/{f1}': { rename: { param: { f0: 't0', f1: 't1' } } },
      }
    } as any, { paths: {} } as any)

    // each() iterates in SORTED key order, so the result is bar, foo, zed —
    // not declaration order.
    assert.deepStrictEqual(paths.map((p: any) => p.segments), [
      [{ lit: 'bar' }, { var: 'bar' }],
      [{ lit: 'foo' }],
      // Renames apply to the NAME, not by rewriting a braced string.
      [{ lit: 'zed' }, { var: 't0' }, { lit: 'dez' }, { var: 't1' }],
    ])

    // No braced strings survive: a consumer never parses a segment.
    for (const p of paths) {
      for (const s of p.segments) {
        assert.ok(null == s.lit || !s.lit.startsWith('{'),
          'a literal segment must not be a braced string: ' + JSON.stringify(s))
      }
    }
  })


  test('resolvePathList: renames do not chain', () => {
    const paths = resolvePathList({
      path: {
        '/groups/{id}/badges/{badge_id}': {
          rename: { param: { badge_id: 'id', id: 'project_id' } }
        },
      }
    } as any, { paths: {} } as any)

    assert.deepStrictEqual(paths[0].segments, [
      { lit: 'groups' }, { var: 'project_id' },
      { lit: 'badges' }, { var: 'id' },
    ])
  })


  test('resolvePathList: a repeated placeholder renames consistently', () => {
    const paths = resolvePathList({
      path: { '/a/{id}/b/{id}': { rename: { param: { id: 'thing_id' } } } }
    } as any, { paths: {} } as any)

    assert.deepStrictEqual(paths[0].segments, [
      { lit: 'a' }, { var: 'thing_id' },
      { lit: 'b' }, { var: 'thing_id' },
    ])
  })


  // A placeholder beside other text in its element: test/path-segments.tsv.


})

