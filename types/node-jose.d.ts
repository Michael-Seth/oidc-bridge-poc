declare module 'node-jose' {
  export namespace JWK {
    interface Key {
      kid: string;
      toPEM(isPrivate?: boolean): string;
      toJSON(): any;
    }

    interface CreateKeyOptions {
      alg?: string;
      use?: string;
    }

    function createKey(kty: string, size: number, options?: CreateKeyOptions): Promise<Key>;
  }

  export interface KeyStore {
    add(key: JWK.Key): Promise<JWK.Key>;
    get(kid: string): JWK.Key | undefined;
    all(): JWK.Key[];
    toJSON(isPrivate?: boolean): any;
  }

  export function createKeyStore(): KeyStore;
}
