import type { TransformResult } from '../transform';
declare const topTransform: (ctx: any) => Promise<TransformResult>;
declare function ensureDescription(info: any): string;
declare function resolveSummary(def: any): string | undefined;
declare function resolveWebsite(def: any, servers: any[]): string | undefined;
declare function homepageFromServer(url: any): string | undefined;
declare function resolveSecurity(def: any): Record<string, any> | null;
declare function tokenTarget(tokenUrl: string, server: any): {
    path: string;
} | {
    url: string;
} | null;
declare function findAuthPrefix(text: unknown): string | null;
declare function stringifyInfoScalars(node: any): any;
export { topTransform, stringifyInfoScalars, resolveSecurity, resolveSummary, ensureDescription, resolveWebsite, homepageFromServer, findAuthPrefix, tokenTarget, };
