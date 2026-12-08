import type { Transform } from '../transform';
import type { GuideEntity } from '../types';
import type { PathDesc } from '../desc';
declare const entityTransform: Transform;
declare function filterEntityAncestors(entities: Record<string, any>): void;
declare function mergeCollectionPaths(guide: any, log?: any, recordRef?: (pathStr: string, methods: string[], collection: boolean) => string | null, distinct?: (sharePath: string, shareMethods: string[], itemPath: string, itemMethods: string[]) => boolean): string[];
declare function mergeFoldedEntities(guide: any, log?: any): string[];
declare function mergeCommandEntities(guide: any, log?: any, stays?: (pathStr: string) => boolean): string[];
declare function joinPathMethods(guide: any, log?: any, rank?: (method: string) => number): string[];
declare function separateNamespaces(guide: any, log?: any, recordRef?: (pathStr: string, methods: string[], collection: boolean) => string | null, isVersion?: (part: string) => boolean, recordName?: (ref: string) => string): {
    added: string[];
    emptied: string[];
};
declare function separateSharedPoints(guide: any, def: any, log?: any): string[];
declare function resolvePathList(guideEntity: GuideEntity, def: {
    paths: Record<string, any>;
}): PathDesc[];
declare function buildRelations(guideEntity: any, paths$: PathDesc[]): {
    ancestors: any[];
};
export { filterEntityAncestors, resolvePathList, buildRelations, entityTransform, mergeCollectionPaths, mergeFoldedEntities, mergeCommandEntities, joinPathMethods, separateNamespaces, separateSharedPoints, };
