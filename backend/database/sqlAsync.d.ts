/**
 * Type declarations for sqlAsync module
 */

/**
 * SQLAsync class that provides async versions of SQLite operations
 */
declare class SQLAsync {
    runAsync(query: string, params?: any[]): Promise<any>;
    allAsync(query: string, params?: any[]): Promise<any[]>;
    getAsync(query: string, params?: any[]): Promise<any>;
}

declare const sqlAsync: SQLAsync;

export = sqlAsync;
