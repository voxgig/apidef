type Credential = 'required' | 'optional' | 'none' | 'unspecified';
type CredentialCounts = Record<Credential, number>;
declare function credential(security: any, declared: boolean): Credential;
declare function graphqlCredential(auth: any, security?: any): Credential;
declare function correctsSecurity(op: any): boolean;
declare function pointSecurity(def: any, guideOp: any, point: {
    m: string;
    o: string;
}): any;
declare function credentialHeaders(schemes: any, security: any): Map<string, string>;
declare function routeSecurity(guide: any, method: string, path: string, security: any, graphql?: boolean): any;
declare function credentialCounts(def: any, guide: any, declared: boolean, auth: any): CredentialCounts;
export type { Credential, CredentialCounts, };
export { credential, credentialCounts, credentialHeaders, correctsSecurity, graphqlCredential, pointSecurity, routeSecurity, };
