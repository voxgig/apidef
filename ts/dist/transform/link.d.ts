import type { ModelLink, ModelPoint } from '../model';
import type { GuideLink } from '../types';
declare function answerLinks(def: any, method: string, pathStr: string, res: any, action?: string): Record<string, GuideLink> | undefined;
declare function markLinks(guide: any, def: any): void;
declare function pointLinks(gpath: any, mpoint: ModelPoint): ModelLink[] | undefined;
declare function linkErrors(guide: any): string[];
export { answerLinks, linkErrors, markLinks, pointLinks, };
