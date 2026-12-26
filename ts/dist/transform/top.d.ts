import type { TransformResult } from '../transform';
declare const topTransform: (ctx: any) => Promise<TransformResult>;
declare function ensureDescription(info: any): string;
declare function resolveSummary(def: any): string | undefined;
declare function resolveWebsite(def: any, servers: any[]): string | undefined;
declare function homepageFromServer(url: any): string | undefined;
type Security = {
    scheme: Record<string, Record<string, any>>;
    requirement: string[][];
};
declare function resolveSecurity(def: any, guide?: any, option?: Record<string, Record<string, any>>): Security | null;
declare function primaryScheme(def: any, schemes?: Record<string, any>, guided?: Record<string, any>): string | undefined;
declare function withGuideSecurity(security: Security | null, guide: any, def: any): Security | null;
declare function withGuideServers(servers: any[], guide: any): any[];
declare function templateTokens(template: string): string[];
declare function guideDeclarationErrors(guide: any, def: any, auth?: any): string[];
declare function tokenTarget(tokenUrl: string, server: any): {
    path: string;
} | {
    url: string;
} | null;
declare function pointServers(def: any, path: string, method: string, warn?: (note: string) => void): Record<string, any>[] | undefined;
declare function asciiLower(text: string): string;
declare function findAuthPrefix(text: unknown): string | null;
declare function declaresScheme(def: any, guide: any): boolean;
declare function stringifyInfoScalars(node: any): any;
export { topTransform, asciiLower, stringifyInfoScalars, resolveSecurity, primaryScheme, declaresScheme, withGuideSecurity, withGuideServers, guideDeclarationErrors, templateTokens, resolveSummary, ensureDescription, resolveWebsite, homepageFromServer, findAuthPrefix, tokenTarget, pointServers, };
