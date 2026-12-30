"use strict";
/* Copyright (c) 2024-2026 Voxgig, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.copyNode = copyNode;
exports.decycle = decycle;
exports.nodeKeys = nodeKeys;
// By the object that holds a closing reference: its key, and its text as JSON.
const CLOSING = new WeakMap();
// A reader that names its key reads the schema a closing reference goes back
// to, but no walk over the keys of an object meets one, so every walk ends.
function decycle(root) {
    // The place of each node above the one walked.
    const onPath = new Map();
    // A node met again beside those is shared, and closes no cycle.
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
            const start = onPath.get(val);
            if (undefined !== start) {
                const mark = `[Circular *${start.join('.')}]`;
                if (Array.isArray(node)) {
                    node[key] = mark;
                }
                else {
                    hide(node, key, mark);
                }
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
function hide(holder, key, mark) {
    if (!CLOSING.has(holder)) {
        CLOSING.set(holder, new Map());
        Object.defineProperty(holder, 'toJSON', { value: marked, configurable: true });
    }
    CLOSING.get(holder).set(key, mark);
    Object.defineProperty(holder, key, { enumerable: false });
}
function marked() {
    const marks = CLOSING.get(this);
    return Object.fromEntries(nodeKeys(this).map((key) => [key, marks.get(key) ?? this[key]]));
}
function nodeKeys(node) {
    const marks = CLOSING.get(node);
    return undefined === marks ? Object.keys(node) : Object.getOwnPropertyNames(node)
        .filter((key) => marks.has(key) || Object.prototype.propertyIsEnumerable.call(node, key));
}
// No cycle runs through a copy, so every key of one is in sight.
function copyNode(node) {
    return CLOSING.has(node) ? Object.fromEntries(nodeKeys(node).map((key) => [key, node[key]])) : { ...node };
}
//# sourceMappingURL=decycle.js.map