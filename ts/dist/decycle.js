"use strict";
/* Copyright (c) 2024-2026 Voxgig, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.decycle = decycle;
exports.decycledChild = decycledChild;
exports.decycledChildren = decycledChildren;
// The edges decycle cut, so that a reader of a schema still sees through them; a clone has none.
const DECYCLED = new WeakMap();
function decycledChild(holder, key) {
    const cut = DECYCLED.get(holder)?.get(String(key));
    return undefined === cut ? holder[key] : cut;
}
function decycledChildren(holder) {
    const cuts = DECYCLED.get(holder);
    return undefined === cuts ? Object.values(holder) :
        Object.keys(holder).map((key) => cuts.get(key) ?? holder[key]);
}
function decycle(root) {
    // Entry path of each node on the current ancestor chain; presence in this
    // map is what identifies a back-edge. Nodes are removed on the way out, so
    // a node reachable twice as a *sibling* is not treated as a cycle.
    const onPath = new Map();
    // Fully-processed nodes. Revisiting one is legitimate sharing, not a cycle,
    // and must not be walked (or copied) again.
    const done = new WeakSet();
    const path = [];
    const walk = (node) => {
        if (null == node || 'object' !== typeof node)
            return;
        if (done.has(node))
            return;
        if (!Array.isArray(node) && null === Object.getPrototypeOf(node)) {
            Object.setPrototypeOf(node, Object.prototype);
        }
        onPath.set(node, path.slice());
        const keys = Array.isArray(node) ?
            node.map((_, i) => i) : Object.keys(node);
        for (const key of keys) {
            const val = node[key];
            if (null == val || 'object' !== typeof val)
                continue;
            const cyclePath = onPath.get(val);
            if (undefined !== cyclePath) {
                let cuts = DECYCLED.get(node);
                if (undefined === cuts) {
                    cuts = new Map();
                    DECYCLED.set(node, cuts);
                }
                cuts.set(String(key), val);
                node[key] = `[Circular *${cyclePath.join('.')}]`;
                continue;
            }
            path.push(String(key));
            walk(val);
            path.pop();
        }
        onPath.delete(node);
        done.add(node);
    };
    walk(root);
    return root;
}
//# sourceMappingURL=decycle.js.map