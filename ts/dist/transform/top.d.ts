import type { TransformResult } from '../transform';
declare const topTransform: (ctx: any) => Promise<TransformResult>;
declare function ensureDescription(info: any): string;
declare function resolveSummary(def: any): string | undefined;
declare function resolveWebsite(def: any, servers: any[]): string | undefined;
declare function homepageFromServer(url: any): string | undefined;
declare function resolveSecurity(def: any): Record<string, any> | null;
declare function withGuideSecurity(security: Record<string, any> | null, guide: any, def: any): Record<string, any> | null;
declare function withGuideServers(servers: any[], guide: any): any[];
declare function templateTokens(template: string): string[];
declare function guideDeclarationErrors(guide: any, def: any): string[];
declare function tokenTarget(tokenUrl: string, server: any): {
    path: string;
} | {
    url: string;
} | null;
declare function findAuthPrefix(text: unknown): string | null;
declare function declaresScheme(def: any, guide: any): boolean;
declare function stringifyInfoScalars(node: any): any;
export { topTransform, stringifyInfoScalars, resolveSecurity, declaresScheme, withGuideSecurity, withGuideServers, guideDeclarationErrors, templateTokens, resolveSummary, ensureDescription, resolveWebsite, homepageFromServer, findAuthPrefix, tokenTarget, };
