import type { Transform } from '../transform';
import type { PathSegment } from '../desc';
import type { ModelRelationLink } from '../model';
type Reference = {
    entity: string;
    via: string;
};
type References = {
    query: Reference[];
    body: Reference[];
    field: Reference[];
};
type AreaPath = {
    plain: boolean;
    candidates: string[];
};
type AreaReading = {
    run: string[];
    area: Record<string, string>;
    segment: Record<string, string>;
};
declare const relationTransform: Transform;
declare function ownSegmentIndex(segments: PathSegment[], entity: string): number;
declare function pathLinks(segments: PathSegment[], entity: string, entities: ReadonlySet<string>): ModelRelationLink[];
declare function combineChains(chains: ModelRelationLink[][]): ModelRelationLink[][];
declare function pathChains(entity: string, entities: ReadonlySet<string>, paths: PathSegment[][]): ModelRelationLink[][];
declare function idTarget(name: string, entities: ReadonlySet<string>): string | undefined;
declare function entityChains(entity: string, chains: ReadonlyMap<string, ModelRelationLink[][]>, found: References): ModelRelationLink[][];
declare function versionLiteral(lit: string): boolean;
declare function leadingRun(paths: ReadonlyMap<string, PathSegment[][]>): string[];
declare function areaCandidates(segments: PathSegment[], entity: string, entities: ReadonlySet<string>, run: string[]): string[];
declare function areaPath(segments: PathSegment[], entity: string, entities: ReadonlySet<string>, run: string[]): AreaPath;
declare function entityArea(paths: AreaPath[]): string | undefined;
declare function readAreas(paths: ReadonlyMap<string, PathSegment[][]>): AreaReading;
export type { Reference, References, AreaPath, AreaReading, };
export { relationTransform, ownSegmentIndex, pathLinks, combineChains, pathChains, idTarget, entityChains, versionLiteral, leadingRun, areaCandidates, areaPath, entityArea, readAreas, };
