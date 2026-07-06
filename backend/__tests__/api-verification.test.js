const fs = require('fs');
const path = require('path');

jest.mock('../functions/staging/queue', () => ({ add: jest.fn() }));
jest.mock('../functions/middleware/authenticateApiKey', () => ({
    updateApiKeyLastUsed: jest.fn(() => Promise.resolve()),
}));

const dbPath = path.join(__dirname, '..', '.sql', 'api-verification-test.db');
process.env.DB_PATH = dbPath;

const queue = require('../functions/staging/queue');
const { updateApiKeyLastUsed } = require('../functions/middleware/authenticateApiKey');
const { initializeDatabase } = require('../database/connection');
const { verifyApiRequest } = require('../functions/route_fns/verify/apiVerification');
const { getVerificationRequest } = require('../functions/route_fns/verify/verificationDB');

function responseDouble() {
    const res = { statusCode: 200, body: undefined };
    res.status = jest.fn((statusCode) => {
        res.statusCode = statusCode;
        return res;
    });
    res.json = jest.fn((body) => {
        res.body = body;
        return res;
    });
    return res;
}

function removeDatabaseFiles() {
    for (const suffix of ['', '-shm', '-wal']) {
        const file = `${dbPath}${suffix}`;
        if (fs.existsSync(file)) fs.unlinkSync(file);
    }
}

describe('programmatic verification API handler', () => {
    let db;

    beforeAll(() => {
        removeDatabaseFiles();
        db = initializeDatabase();
        global.databaseInstance = db;
    });

    beforeEach(() => {
        db.prepare('DELETE FROM verification_requests').run();
        queue.add.mockReset().mockResolvedValue({ success: true });
        updateApiKeyLastUsed.mockReset().mockResolvedValue(undefined);
    });

    afterAll(() => {
        if (db?.open) db.close();
        global.databaseInstance = null;
        removeDatabaseFiles();
    });

    test('validates the email array before creating a job', async () => {
        const res = responseDouble();
        await verifyApiRequest({ body: { emails: ['not-an-email'] } }, res);

        expect(res.statusCode).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.errors[0]).toContain('Invalid email format');
        expect(queue.add).not.toHaveBeenCalled();
    });

    test('accepts a multi-email job and persists processing status', async () => {
        const res = responseDouble();
        const req = {
            body: { emails: ['one@example.com', 'two@example.com'] },
            user: { apiKeyId: 7 },
        };

        await verifyApiRequest(req, res);

        expect(res.statusCode).toBe(202);
        expect(res.body).toMatchObject({
            success: true,
            data: { total_emails: 2, status: 'processing' },
        });
        expect(res.body.data.verification_request_id).toMatch(/^api-/);
        expect(queue.add).toHaveBeenCalledWith({
            request_id: res.body.data.verification_request_id,
            emails: req.body.emails,
            response_url: '',
        });

        const stored = await getVerificationRequest(res.body.data.verification_request_id);
        expect(stored.status).toBe('processing');
        expect(stored.emails).toEqual(req.body.emails);
    });

    test('returns a server error when the queue rejects the job', async () => {
        queue.add.mockResolvedValue({ success: false });
        const res = responseDouble();

        await verifyApiRequest({ body: { emails: ['one@example.com'] } }, res);

        expect(res.statusCode).toBe(500);
        expect(res.body).toEqual({
            success: false,
            message: 'Failed to add request to verification queue',
        });
    });
});
