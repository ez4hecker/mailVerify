const winston = require('winston');
const { loggerTypes } = require('../../logging/logger');
const dnsPromises = require('dns/promises');
const emailSplit = require('../../utils/emailSplit');

const MX_CACHE_TTL = 10 * 60 * 1000; // 10 minutes
const mxCache = new Map(); // key: domain, value: { records: MxRecord[], timestamp: number }

function evictOldestEntries() {
	if (mxCache.size > 5000) {
		const entries = [...mxCache.entries()];
		entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
		const toRemove = entries.slice(0, 1000);
		for (const [key] of toRemove) {
			mxCache.delete(key);
		}
	}
}

async function getMXRecords(email) {
	const logger = winston.loggers.get(loggerTypes.verifier);
	let mx_records = [];
	const { username, domain } = emailSplit(email);

	// Check cache first
	const cached = mxCache.get(domain);
	if (cached && (Date.now() - cached.timestamp) < MX_CACHE_TTL) {
		return cached.records;
	}

	try {
		const dns_response = await Promise.race([
			dnsPromises.resolveMx(domain),
			(async () => {
				return new Promise(res => setTimeout(() => res([]), 10 * 1000));
			})(),
		]);
		mx_records = dns_response || [];

		// Store in cache after successful lookup
		if (mx_records.length > 0) {
			mxCache.set(domain, { records: mx_records, timestamp: Date.now() });
			evictOldestEntries();
		}
	} catch (error) {
		logger.error(`getMXRecords() error -> ${error?.toString()}`);
	} finally {
		return mx_records;
	}
}

function clearCache() {
	mxCache.clear();
}

module.exports = getMXRecords;
module.exports.clearCache = clearCache;
