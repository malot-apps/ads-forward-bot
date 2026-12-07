declare module 'node:sqlite' {
  export interface SQLInputValue {}
  export type SQLOutputValue = string | number | bigint | Uint8Array | null;

  export interface StatementSync {
    all(...params: unknown[]): Record<string, SQLOutputValue>[];
    get(...params: unknown[]): Record<string, SQLOutputValue> | undefined;
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  }

  export class DatabaseSync {
    constructor(location: string, options?: { open?: boolean; readOnly?: boolean });
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
