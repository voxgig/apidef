/* Copyright (c) 2024-2026 Voxgig, MIT License */


// By the object that holds a closing reference: its key, and its text as JSON.
const CLOSING = new WeakMap<object, Map<string, string>>()

// A reader that names its key reads the schema a closing reference goes back
// to, but no walk over the keys of an object meets one, so every walk ends.
function decycle(root: any) {
  // The place of each node above the one walked.
  const onPath = new Map<any, string[]>()
  // A node met again beside those is shared, and closes no cycle.
  const done = new WeakSet<any>()
  const path: string[] = []

  const walk = (node: any) => {
    if (null == node || 'object' !== typeof node) return
    if (done.has(node)) return

    if (!Array.isArray(node) && null === Object.getPrototypeOf(node)) {
      Object.setPrototypeOf(node, Object.prototype)
    }

    onPath.set(node, path.slice())

    const keys = Array.isArray(node) ?
      node.map((_: any, i: number) => i) : Object.keys(node)

    for (const key of keys as any[]) {
      const val = node[key]
      if (null == val || 'object' !== typeof val) continue

      const start = onPath.get(val)
      if (undefined !== start) {
        const mark = `[Circular *${start.join('.')}]`
        if (Array.isArray(node)) {
          node[key] = mark
        }
        else {
          hide(node, key, mark)
        }
        continue
      }

      path.push(String(key))
      walk(val)
      path.pop()
    }

    onPath.delete(node)
    done.add(node)
  }

  walk(root)
  return root
}


function hide(holder: any, key: string, mark: string) {
  if (!CLOSING.has(holder)) {
    CLOSING.set(holder, new Map())
    Object.defineProperty(holder, 'toJSON', { value: marked, configurable: true })
  }
  CLOSING.get(holder)!.set(key, mark)
  Object.defineProperty(holder, key, { enumerable: false })
}


function marked(this: any): any {
  const marks = CLOSING.get(this)!
  return Object.fromEntries(nodeKeys(this).map((key) => [key, marks.get(key) ?? this[key]]))
}


function nodeKeys(node: any): string[] {
  const marks = CLOSING.get(node)
  return undefined === marks ? Object.keys(node) : Object.getOwnPropertyNames(node)
    .filter((key) => marks.has(key) || Object.prototype.propertyIsEnumerable.call(node, key))
}


// No cycle runs through a copy, so every key of one is in sight.
function copyNode(node: any): any {
  return CLOSING.has(node) ? Object.fromEntries(nodeKeys(node).map((key) => [key, node[key]])) : { ...node }
}


export {
  copyNode,
  decycle,
  nodeKeys,
}
