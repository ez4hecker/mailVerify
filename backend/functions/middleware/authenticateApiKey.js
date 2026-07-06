/**
 * API Key Authentication Middleware
 * Validates API keys from Authorization header and authenticates users
 */

const { validateApiKeyFormat, compareApiKey, getApiKeyLookupHash } = require('../utils/apikey');
const { getDatabase } = require('../../database/connection');


/**
 * @typedef {Object} AuthenticatedUser
 * @property {number} [apiKeyId] - API Key ID (only present for API key auth)
 * @property {string} [email] - User email (only present for session auth)
 */

/**
 * Middleware to authenticate API key from Authorization header
 * Format: Bearer brndnv_sk_xxxxx...
 *
 * @param {import('express').Request & { user?: AuthenticatedUser }} req - Express request object
 * @param {import('express').Response} res - Express response object
 * @param {import('express').NextFunction} next - Express next function
 * @returns {Promise<void | import('express').Response>}
 */
async function authenticateApiKey(req, res, next) {
    try {
        // Extract API key from Authorization header
        const authHeader = req.headers['authorization'];
        const apiKey = authHeader && authHeader.startsWith('Bearer brndnv_sk_')
            ? authHeader.substring(7)
            : null;

        if (!apiKey) {
            res.status(401).json({
                success: false,
                message: 'API key is required'
            });
            return;
        }


        // Validate API key format
        if (!validateApiKeyFormat(apiKey)) {
            res.status(401).json({
                success: false,
                message: 'Invalid API key format'
            });
            return;
        }


        // Find and validate API key in database
        const validApiKey = await validateAndFetchApiKey(apiKey);

        if (!validApiKey) {
            res.status(401).json({
                success: false,
                message: 'Invalid or expired API key'
            });
            return;
        }


        // Attach API key information to request object (single-user system)
        req.user = {
            apiKeyId: validApiKey.id
        };


        next();

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('API key authentication error:', errorMessage);

        res.status(401).json({
            success: false,
            message: 'Authentication failed'
        });
        return;

    } finally {
        console.debug('API key authentication process completed');
    }
}


/**
 * @typedef {Object} ApiKeyRow
 * @property {number} id
 * @property {string} name
 * @property {string} key_hash
 * @property {string | null} [lookup_hash]
 * @property {string | null} expires_at
 */

/**
 * @param {ApiKeyRow} key
 * @returns {boolean}
 */
function isExpired(key) {
    if (!key.expires_at) {
        return false;
    }

    return new Date(key.expires_at) < new Date();
}

/**
 * @param {import('better-sqlite3').Database} db
 * @param {number} keyId
 * @param {string} lookupHash
 * @returns {void}
 */
function backfillLookupHash(db, keyId, lookupHash) {
    try {
        db.prepare(`
            UPDATE api_keys
            SET lookup_hash = ?
            WHERE id = ?
        `).run(lookupHash, keyId);
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.warn('Failed to backfill API key lookup hash:', errorMessage);
    }
}

/**
 * @param {ApiKeyRow} key
 * @returns {{id: number, name: string, expires_at: string | null} | null}
 */
function toValidApiKey(key) {
    if (isExpired(key)) {
        return null;
    }

    return {
        id: key.id,
        name: key.name,
        expires_at: key.expires_at
    };
}

/**
 * Validate API key and fetch from database.
 * Uses a keyed lookup hash for normal O(1) lookup, then verifies with bcrypt.
 * Existing keys without lookup_hash are still supported and backfilled on first use.
 *
 * @param {string} apiKey - Plain text API key
 * @returns {Promise<{id: number, name: string, expires_at: string | null} | null>}
 */
async function validateAndFetchApiKey(apiKey) {
    try {
        const db = getDatabase();
        const lookupHash = getApiKeyLookupHash(apiKey);

        const indexedKey = /** @type {ApiKeyRow | undefined} */ (db.prepare(`
            SELECT id, name, key_hash, lookup_hash, expires_at
            FROM api_keys
            WHERE is_revoked = 0 AND lookup_hash = ?
            LIMIT 1
        `).get(lookupHash));

        if (indexedKey) {
            const isMatch = await compareApiKey(apiKey, indexedKey.key_hash);
            if (!isMatch) {
                return null;
            }

            return toValidApiKey(indexedKey);
        }

        // Backward-compatible fallback for keys created before lookup_hash existed,
        // or if the optional lookup secret was rotated. Successful matches are backfilled.
        const apiKeys = /** @type {ApiKeyRow[]} */ (db.prepare(`
            SELECT id, name, key_hash, lookup_hash, expires_at
            FROM api_keys
            WHERE is_revoked = 0
        `).all());

        for (const key of apiKeys) {
            const isMatch = await compareApiKey(apiKey, key.key_hash);

            if (isMatch) {
                const validApiKey = toValidApiKey(key);
                if (!validApiKey) {
                    return null;
                }

                if (key.lookup_hash !== lookupHash) {
                    backfillLookupHash(db, key.id, lookupHash);
                }

                return validApiKey;
            }
        }

        return null;

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('API key validation error:', errorMessage);
        return null;

    } finally {
        console.debug('API key validation process completed');
    }
}


/**
 * Update last_used timestamp for API key
 * Runs asynchronously without blocking the request
 *
 * @param {number} apiKeyId - API key ID
 * @returns {Promise<void>}
 */
async function updateApiKeyLastUsed(apiKeyId) {
    try {
        const db = getDatabase();
        const now = new Date().toISOString();

        db.prepare(`
            UPDATE api_keys
            SET last_used = ?
            WHERE id = ?
        `).run(now, apiKeyId);

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('Failed to update last_used timestamp:', errorMessage);
        throw error;

    } finally {
        console.debug('API key last_used update completed');
    }
}


// Export middleware and utility function
module.exports = {
    authenticateApiKey,
    updateApiKeyLastUsed,
};
