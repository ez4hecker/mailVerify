const sqldb = require('./connect_sql');

function normalizeParams(params) {
	if (params === undefined || params === null) return [];
	return Array.isArray(params) ? params : [params];
}

/**
 * Async facade over better-sqlite3 so the existing verifier queue/recovery code
 * can keep awaiting runAsync/allAsync/getAsync while using the maintained
 * better-sqlite3 runtime dependency.
 */
class SQLAsync {
	constructor() {}

	/**
	 * @param {string} query - SQL query
	 * @param {any[]} [params] - SQL params
	 * @returns {Promise<import('better-sqlite3').RunResult>}
	 */
	async runAsync(query, params) {
		return sqldb.prepare(query).run(...normalizeParams(params));
	}

	/**
	 * @param {string} query - SQL query
	 * @param {any[]} [params] - SQL params
	 * @returns {Promise<any[]>}
	 */
	async allAsync(query, params) {
		return sqldb.prepare(query).all(...normalizeParams(params));
	}

	/**
	 * @param {string} query - SQL query
	 * @param {any[]} [params] - SQL params
	 * @returns {Promise<any>}
	 */
	async getAsync(query, params) {
		return sqldb.prepare(query).get(...normalizeParams(params));
	}
}

const sqlAsync = new SQLAsync();

module.exports = sqlAsync;
