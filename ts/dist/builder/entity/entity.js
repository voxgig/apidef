"use strict";
/* Copyright (c) 2025 Voxgig, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveEntity = resolveEntity;
exports.entitySource = entitySource;
exports.gcEntityFiles = gcEntityFiles;
exports.entityAncestorSource = entityAncestorSource;
const node_path_1 = __importDefault(require("node:path"));
const jostraca_1 = require("jostraca");
const types_1 = require("../../types");
const utility_1 = require("../../utility");
function resolveEntity(apimodel, opts) {
    const kit = apimodel.main[types_1.KIT];
    const barrel = [
        '# Entity Models\n'
    ];
    const entityFiles = [];
    (0, jostraca_1.each)(kit.entity, ((entity, entityName) => {
        const entityFile = (null == opts.outprefix ? '' : opts.outprefix) + entityName + '.aontu';
        entityFiles.push({ name: entityFile, src: entitySource(entity) });
        barrel.push(`@"./${node_path_1.default.basename(entityFile)}"`);
    }));
    const indexFile = (null == opts.outprefix ? '' : opts.outprefix) + 'entity-index.aontu';
    return function apiEntityBuilder() {
        (0, jostraca_1.Folder)({ name: 'entity' }, () => {
            (0, jostraca_1.each)(entityFiles, (entityFile) => {
                (0, jostraca_1.File)({ name: entityFile.name }, () => (0, jostraca_1.Content)(entityFile.src));
            });
            (0, jostraca_1.File)({ name: indexFile }, () => (0, jostraca_1.Content)(barrel.join('\n')));
        });
    };
}
// The text of one entity's model file.
function entitySource(entity) {
    const { model, relations } = entityAncestorSource(entity);
    let entityJSONIC = (0, utility_1.formatJSONIC)(model, { comments: false }).trim();
    entityJSONIC = entityJSONIC.substring(1, entityJSONIC.length - 1);
    return `# Entity: ${entity.name}\n\n` +
        `main: ${types_1.KIT}: entity: ${entity.name}: {\n\n` +
        `  alias: field: ${fieldAliases(entity)}\n` +
        entityJSONIC +
        relations +
        '\n\n}\n';
}
function entityAncestorSource(entity) {
    const model = { ...entity };
    const ancestors = entity.relations?.ancestors ?? [];
    if (null != entity.relations) {
        model.relations = { ...entity.relations };
        delete model.relations.ancestors;
        if (0 === Object.keys(model.relations).length)
            delete model.relations;
    }
    const chains = ancestors.map(chain => '    [' + chain.map(name => 'path(' + JSON.stringify('$.main.kit.entity.' + name) + ')').join(' ') + ']');
    return { model, relations: 0 === chains.length ? '' :
            '\n  relations: ancestors: [\n' + chains.join('\n') + '\n  ]' };
}
function gcEntityFiles(fs, log, modelFolder, outprefix, entityNames) {
    const prefix = null == outprefix ? '' : outprefix;
    return (0, utility_1.gcModelFiles)(fs, log, modelFolder, 'entity', prefix, [
        ...entityNames.map((name) => prefix + name + '.aontu'),
        prefix + 'entity-index.aontu',
    ]);
}
function fieldAliases(_entity) {
    return '{}';
}
//# sourceMappingURL=entity.js.map