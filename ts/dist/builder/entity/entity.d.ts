import type { ApiDefOptions } from '../../types';
import type { ModelArea } from '../../model';
declare function resolveEntity(apimodel: any, opts: ApiDefOptions): () => void;
declare function areaSource(areas: Record<string, ModelArea> | undefined): string | undefined;
declare function entitySource(entity: any): string;
declare function entityAncestorSource(entity: any): {
    model: any;
    relations: string;
};
declare function gcEntityFiles(fs: any, log: any, modelFolder: string, outprefix: string | undefined, entityNames: string[]): string[];
declare function gcAreaFiles(fs: any, log: any, modelFolder: string, outprefix: string | undefined, areas: Record<string, ModelArea> | undefined): string[];
export { resolveEntity, entitySource, areaSource, gcEntityFiles, gcAreaFiles, entityAncestorSource, };
