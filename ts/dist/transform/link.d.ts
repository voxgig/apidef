import type { ModelLink, ModelPoint } from '../model';
import type { GuideLink } from '../types';
type Held = {
    at: string;
    props: Record<string, any>;
};
declare function wordsOf(name: string): string[];
declare function flat(name: string): string;
declare function isText(schema: any): boolean;
declare function objectProps(schema: any): Record<string, any> | undefined;
declare function heldObjects(def: any, method: string, pathStr: string, res: any): Held[];
declare function answerLinks(def: any, method: string, pathStr: string, res: any, action?: string): Record<string, GuideLink> | undefined;
declare function markLinks(guide: any, def: any): void;
declare function pointLinks(gpath: any, mpoint: ModelPoint): ModelLink[] | undefined;
declare function linkErrors(guide: any): string[];
export type { Held, };
export { answerLinks, flat, heldObjects, isText, linkErrors, markLinks, objectProps, pointLinks, wordsOf, };
