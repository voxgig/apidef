"use strict";
/* Copyright (c) 2025 Voxgig, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveEntity = resolveEntity;
exports.entitySource = entitySource;
exports.areaSource = areaSource;
exports.gcEntityFiles = gcEntityFiles;
exports.gcAreaFiles = gcAreaFiles;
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
    // A project's model file includes the entity index, so the index brings in the areas.
    const areaFile = areaFileName(opts.outprefix);
    const areaSrc = areaSource(kit.area);
    if (null != areaSrc) {
        barrel.push(`@"../area/${areaFile}"`);
    }
    return function apiEntityBuilder() {
        (0, jostraca_1.Folder)({ name: 'entity' }, () => {
            (0, jostraca_1.each)(entityFiles, (entityFile) => {
                (0, jostraca_1.File)({ name: entityFile.name }, () => (0, jostraca_1.Content)(entityFile.src));
            });
            (0, jostraca_1.File)({ name: indexFile }, () => (0, jostraca_1.Content)(barrel.join('\n')));
        });
        if (null != areaSrc) {
            (0, jostraca_1.Folder)({ name: 'area' }, () => {
                (0, jostraca_1.File)({ name: areaFile }, () => (0, jostraca_1.Content)(areaSrc));
            });
        }
    };
}
function areaFileName(outprefix) {
    return (null == outprefix ? '' : outprefix) + 'area.aontu';
}
// The text of the area model file; undefined when the model has no area.
function areaSource(areas) {
    const names = (0, utility_1.sortedKeys)(areas);
    return 0 === names.length ? undefined :
        '# Areas\n\n' +
            `main: ${types_1.KIT}: area: {\n` +
            names.map((name) => `  ${(0, utility_1.quoteKey)(name)}: { segment: ${JSON.stringify(areas[name].segment)} }\n`).join('') +
            '}\n';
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
// The links are written as model paths, which the JSONIC of the rest cannot hold.
function entityAncestorSource(entity) {
    const model = { ...entity };
    const ancestors = entity.relations?.ancestors ?? [];
    const area = entity.relations?.area;
    if (null != entity.relations) {
        model.relations = { ...entity.relations };
        delete model.relations.ancestors;
        delete model.relations.area;
        if (0 === Object.keys(model.relations).length)
            delete model.relations;
    }
    const lines = [];
    if (0 < ancestors.length) {
        lines.push('    ancestors: [', ...ancestors.map((chain) => '      [' + chain.map(linkSource).join(' ') + ']'), '    ]');
    }
    if (null != area) {
        lines.push('    area: path(' + JSON.stringify('$.main.kit.area.' + area) + ')');
    }
    return { model, relations: 0 === lines.length ? '' :
            '\n  relations: {\n' + lines.join('\n') + '\n  }' };
}
function linkSource(link) {
    return '{ kind: ' + JSON.stringify(link.kind) + ', ' +
        (null == link.via ? '' : 'via: ' + JSON.stringify(link.via) + ', ') +
        'entity: path(' + JSON.stringify('$.main.kit.entity.' + link.entity) + ') }';
}
function gcEntityFiles(fs, log, modelFolder, outprefix, entityNames) {
    const prefix = null == outprefix ? '' : outprefix;
    return (0, utility_1.gcModelFiles)(fs, log, modelFolder, 'entity', prefix, [
        ...entityNames.map((name) => prefix + name + '.aontu'),
        prefix + 'entity-index.aontu',
    ]);
}
// Removes an area file the run did not write, as its areas are gone.
function gcAreaFiles(fs, log, modelFolder, outprefix, areas) {
    return (0, utility_1.gcModelFiles)(fs, log, modelFolder, 'area', null == outprefix ? '' : outprefix, 0 === (0, utility_1.sortedKeys)(areas).length ? [] : [areaFileName(outprefix)]);
}
function fieldAliases(_entity) {
    return '{}';
}
//# sourceMappingURL=entity.js.map