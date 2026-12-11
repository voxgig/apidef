/* Copyright (c) 2025 Voxgig, MIT License */

import Path from 'node:path'

import { each, File, Folder, Content } from 'jostraca'


import type {
  KitModel,
  ApiDefOptions,
} from '../../types'

import {
  KIT
} from '../../types'

import type {
  ModelArea,
  ModelRelationLink,
} from '../../model'

import {
  formatJSONIC,
  gcModelFiles,
  quoteKey,
  sortedKeys,
} from '../../utility'



function resolveEntity(
  apimodel: any,
  opts: ApiDefOptions,
) {
  const kit: KitModel = apimodel.main[KIT]

  const barrel = [
    '# Entity Models\n'
  ]

  const entityFiles: { name: string, src: string }[] = []

  each(kit.entity, ((entity: any, entityName: string) => {
    const entityFile = (null == opts.outprefix ? '' : opts.outprefix) + entityName + '.aontu'

    entityFiles.push({ name: entityFile, src: entitySource(entity) })

    barrel.push(`@"./${Path.basename(entityFile)}"`)
  }))

  const indexFile = (null == opts.outprefix ? '' : opts.outprefix) + 'entity-index.aontu'

  // A project's model file includes the entity index, so the index brings in the areas.
  const areaFile = areaFileName(opts.outprefix)
  const areaSrc = areaSource(kit.area)
  if (null != areaSrc) {
    barrel.push(`@"../area/${areaFile}"`)
  }

  return function apiEntityBuilder() {
    Folder({ name: 'entity' }, () => {
      each(entityFiles, (entityFile) => {
        File({ name: entityFile.name }, () => Content(entityFile.src))
      })

      File({ name: indexFile }, () => Content(barrel.join('\n')))
    })

    if (null != areaSrc) {
      Folder({ name: 'area' }, () => {
        File({ name: areaFile }, () => Content(areaSrc))
      })
    }
  }
}


function areaFileName(outprefix: string | undefined): string {
  return (null == outprefix ? '' : outprefix) + 'area.aontu'
}


// The text of the area model file; undefined when the model has no area.
function areaSource(areas: Record<string, ModelArea> | undefined): string | undefined {
  const names = sortedKeys(areas)
  return 0 === names.length ? undefined :
    '# Areas\n\n' +
    `main: ${KIT}: area: {\n` +
    names.map((name) =>
      `  ${quoteKey(name)}: { segment: ${JSON.stringify(areas![name].segment)} }\n`).join('') +
    '}\n'
}

// The text of one entity's model file.
function entitySource(entity: any): string {
  const { model, relations } = entityAncestorSource(entity)
  let entityJSONIC = formatJSONIC(model, { comments: false }).trim()
  entityJSONIC = entityJSONIC.substring(1, entityJSONIC.length - 1)

  return `# Entity: ${entity.name}\n\n` +
    `main: ${KIT}: entity: ${entity.name}: {\n\n` +
    `  alias: field: ${fieldAliases(entity)}\n` +
    entityJSONIC +
    relations +
    '\n\n}\n'
}


// The links are written as model paths, which the JSONIC of the rest cannot hold.
function entityAncestorSource(entity: any): { model: any, relations: string } {
  const model = { ...entity }
  const ancestors: ModelRelationLink[][] = entity.relations?.ancestors ?? []
  const area: string | undefined = entity.relations?.area
  if (null != entity.relations) {
    model.relations = { ...entity.relations }
    delete model.relations.ancestors
    delete model.relations.area
    if (0 === Object.keys(model.relations).length) delete model.relations
  }

  const lines: string[] = []
  if (0 < ancestors.length) {
    lines.push('    ancestors: [',
      ...ancestors.map((chain) => '      [' + chain.map(linkSource).join(' ') + ']'),
      '    ]')
  }
  if (null != area) {
    lines.push('    area: path(' + JSON.stringify('$.main.kit.area.' + area) + ')')
  }

  return { model, relations: 0 === lines.length ? '' :
    '\n  relations: {\n' + lines.join('\n') + '\n  }' }
}


function linkSource(link: ModelRelationLink): string {
  return '{ kind: ' + JSON.stringify(link.kind) + ', ' +
    (null == link.via ? '' : 'via: ' + JSON.stringify(link.via) + ', ') +
    'entity: path(' + JSON.stringify('$.main.kit.entity.' + link.entity) + ') }'
}


function gcEntityFiles(
  fs: any,
  log: any,
  modelFolder: string,
  outprefix: string | undefined,
  entityNames: string[],
): string[] {
  const prefix = null == outprefix ? '' : outprefix
  return gcModelFiles(fs, log, modelFolder, 'entity', prefix, [
    ...entityNames.map((name) => prefix + name + '.aontu'),
    prefix + 'entity-index.aontu',
  ])
}


// Removes an area file the run did not write, as its areas are gone.
function gcAreaFiles(
  fs: any,
  log: any,
  modelFolder: string,
  outprefix: string | undefined,
  areas: Record<string, ModelArea> | undefined,
): string[] {
  return gcModelFiles(fs, log, modelFolder, 'area', null == outprefix ? '' : outprefix,
    0 === sortedKeys(areas).length ? [] : [areaFileName(outprefix)])
}


function fieldAliases(_entity: any): string {
  return '{}'
}



export {
  resolveEntity,
  entitySource,
  areaSource,
  gcEntityFiles,
  gcAreaFiles,
  entityAncestorSource,
}
