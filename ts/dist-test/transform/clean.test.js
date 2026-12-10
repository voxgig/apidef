"use strict";
/* Copyright (c) 2024-2025 Voxgig Ltd, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const clean_1 = require("../../dist/transform/clean");
(0, node_test_1.describe)('transform-clean', () => {
    (0, node_test_1.test)('basic', async () => {
        node_assert_1.default.ok(clean_1.cleanTransform);
        let c = { apimodel: { a: { x: 1 }, b$: { x: 2 }, c: {}, d: [] } };
        let r = await (0, clean_1.cleanTransform)(c);
        node_assert_1.default.deepStrictEqual(r.ok, true);
        node_assert_1.default.deepStrictEqual(c.apimodel, { a: { x: 1 } });
    });
    (0, node_test_1.test)('preserves empty entity field maps', async () => {
        const ctx = {
            apimodel: { main: { kit: { entity: {
                            empty: { name: 'empty', fields: {}, other: {} },
                            populated: { name: 'populated', fields: { id: { n: 'id', h: 'Id' } } },
                        } } } },
        };
        await (0, clean_1.cleanTransform)(ctx);
        node_assert_1.default.deepStrictEqual(ctx.apimodel.main.kit.entity, {
            empty: { name: 'empty', fields: {} },
            populated: { name: 'populated', fields: { id: { n: 'id', h: 'Id' } } },
        });
    });
    (0, node_test_1.test)('keeps a key named __proto__ as data', async () => {
        const ctx = {
            apimodel: JSON.parse('{"main":{"kit":{"info":{"scheme":{"__proto__":{"type":"apiKey"}}}}}}'),
        };
        await (0, clean_1.cleanTransform)(ctx);
        const scheme = ctx.apimodel.main.kit.info.scheme;
        node_assert_1.default.deepStrictEqual(Object.keys(scheme), ['__proto__']);
        node_assert_1.default.deepStrictEqual(Object.getPrototypeOf(scheme), Object.prototype);
        node_assert_1.default.deepStrictEqual(scheme['__proto__'], { type: 'apiKey' });
    });
});
//# sourceMappingURL=clean.test.js.map