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

import {
  formatJSONIC,
  gcModelFiles,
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

  return function apiEntityBuilder() {
    Folder({ name: 'entity' }, () => {
      each(entityFiles, (entityFile) => {
        File({ name: entityFile.name }, () => Content(entityFile.src))
      })

      File({ name: indexFile }, () => Content(barrel.join('\n')))
    })
  }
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


function entityAncestorSource(entity: any): { model: any, relations: string } {
  const model = { ...entity }
  const ancestors: string[][] = entity.relations?.ancestors ?? []
  if (null != entity.relations) {
    model.relations = { ...entity.relations }
    delete model.relations.ancestors
    if (0 === Object.keys(model.relations).length) delete model.relations
  }
  const chains = ancestors.map(chain => '    [' + chain.map(name =>
    'path(' + JSON.stringify('$.main.kit.entity.' + name) + ')').join(' ') + ']')
  return { model, relations: 0 === chains.length ? '' :
    '\n  relations: ancestors: [\n' + chains.join('\n') + '\n  ]' }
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


function fieldAliases(_entity: any): string {
  return '{}'
}



export {
  resolveEntity,
  entitySource,
  gcEntityFiles,
  entityAncestorSource,
}
