"use strict";
/* Copyright (c) 2026 Voxgig, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DECLARED_KEY = void 0;
exports.describeByExample = describeByExample;
exports.isShown = isShown;
exports.shapeOf = shapeOf;
const utility_1 = require("../utility");
// On a schema taken from an example: the one the definition declares.
const DECLARED_KEY = 'x-apidef-declared';
exports.DECLARED_KEY = DECLARED_KEY;
const METHODS = ['get', 'query', 'put', 'post', 'delete', 'patch'];
const SHAPE_KEYS = ['x-ref', '$ref', 'properties', 'patternProperties', 'additionalProperties', 'items',
    'allOf', 'oneOf', 'anyOf', 'not', 'enum', 'const'];
const LIST_WORD_RE = /^(results?|items|records|data|entries|values?|objects|list|contents?)$/i;
// An answer whose schema says nothing of its shape gets the shape its example
// shows. See docs/explanation/classification-heuristics.md
function describeByExample(parsed) {
    if (!isRecord(parsed.paths))
        return;
    for (const path of Object.keys(parsed.paths)) {
        for (const method of METHODS) {
            const responses = parsed.paths[path]?.[method]?.responses;
            for (const code of isRecord(responses) ? Object.keys(responses) : []) {
                const item = parsed.paths[path];
                const response = /^2(\d\d|xx)$/i.test(code) ? describedResponse(responses[code], path, item) : undefined;
                if (null != response) {
                    // A response, an operation or a whole path may stand under several paths.
                    parsed.paths[path] = withValue(item, [method, 'responses', code], response);
                }
            }
        }
    }
}
function describedResponse(response, path, item) {
    const type = (0, utility_1.jsonMediaType)(response?.content);
    const holder = null == type ? [] : ['content', type];
    const schema = (0, utility_1.valueAt)(response, [...holder, 'schema']);
    const place = null == type && null != response?.content || !saysNothing(schema) ? undefined :
        (0, utility_1.examplePlace)(response);
    if (null == place)
        return undefined;
    const example = (0, utility_1.exampleNode)((0, utility_1.valueAt)(response, place));
    const shape = shapeOf([example]);
    return isMisplacedSchema(example) || !tellsAnswer(shape, path, item) ? undefined :
        withValue(withValue(response, place, example), [...holder, 'schema'], { ...schema, ...shape, [DECLARED_KEY]: schema ?? null });
}
function isShown(schema) {
    return isRecord(schema) && undefined !== schema[DECLARED_KEY];
}
function saysNothing(schema) {
    return null == schema || (isRecord(schema) && [undefined, null, 'object'].includes(schema.type) &&
        SHAPE_KEYS.every((key) => isBare(schema[key])));
}
function isBare(value) {
    return null == value || ('object' === typeof value && 0 === Object.keys(value).length);
}
function isMisplacedSchema(example) {
    return isRecord(example) && 'schema' === Object.keys(example).join() && isRecord(example.schema) &&
        ['properties', 'items', '$ref'].some((key) => null != example.schema[key]);
}
// Whether an example shows what is answered: one record, or a list that is all
// the answer holds or that its route is named for. A list beside other data
// may be a part of a record, and so may one from a path that changes a record.
function tellsAnswer(shape, path, item) {
    const props = shape.properties ?? {};
    const others = Object.keys(props).filter((name) => !(0, utility_1.describesAnswer)(props, name) && !isResultFlag(props, name));
    const lists = others.filter((name) => 'array' === props[name].type);
    if ('array' !== shape.type && 0 === lists.length) {
        return null != shape.properties || null != shape.additionalProperties;
    }
    const parts = (0, utility_1.guideParts)(path);
    const changed = (methods) => methods.some((method) => null != item[method]);
    if ((0, utility_1.isParam)(parts[parts.length - 1]) && changed(['put', 'patch', 'delete'])) {
        return false;
    }
    const beside = others.filter((name) => !lists.includes(name));
    const literals = parts.filter((part) => !(0, utility_1.isParam)(part));
    const last = (0, utility_1.literalName)(literals[literals.length - 1] ?? '');
    return 'array' === shape.type || (1 === lists.length && (0 === beside.length ||
        (LIST_WORD_RE.test(lists[0]) && beside.every((name) => !['object', undefined].includes(props[name].type))))) ||
        (!changed(['put', 'patch']) && lists.some((name) => ('_' + last).endsWith('_' + (0, utility_1.literalName)(name))));
}
function isResultFlag(props, name) {
    return 'result' === name.toLowerCase() && ['boolean', 'string', 'integer'].includes(props[name].type);
}
// The schema that all of the values fit, where null fits any, as does what a
// reference in an example was resolved to. Keys that hold a digit, each over
// an object or a list, are ids rather than names.
function shapeOf(values) {
    const given = values.filter((value) => null != value && null == value['x-ref']);
    const types = new Set(given.map(typeOf));
    if (types.has('number'))
        types.delete('integer');
    const type = 1 === types.size ? [...types][0] : undefined;
    if ('array' === type) {
        return { type, items: shapeOf(given.flat()) };
    }
    if ('object' !== type) {
        return null == type ? {} : { type };
    }
    const held = new Map();
    for (const [name, value] of given.flatMap((entry) => Object.entries(entry))) {
        held.get(name)?.push(value) ?? held.set(name, [value]);
    }
    const kept = [...held.values()];
    if (0 === held.size) {
        return { type };
    }
    if ([...held.keys()].every((name) => /\d/.test(name)) && kept.flat().every((value) => 'object' === typeof value)) {
        return { type, additionalProperties: shapeOf(kept.flat()) };
    }
    const properties = Object.create(null);
    held.forEach((value, name) => { properties[name] = shapeOf(value); });
    return { type, properties };
}
function typeOf(value) {
    return Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
}
// A copy with the value at the place, sharing every other node.
function withValue(node, place, value) {
    if (0 === place.length)
        return value;
    const [name, ...rest] = place;
    const copy = Object.assign(Object.create(null == node ? null : Object.getPrototypeOf(node)), node);
    copy[name] = withValue(node?.[name], rest, value);
    return copy;
}
function isRecord(node) {
    return null != node && 'object' === typeof node && !Array.isArray(node);
}
//# sourceMappingURL=example.js.map