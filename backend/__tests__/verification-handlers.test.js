const fs = require('fs');
const path = require('path');

jest.mock('../functions/verifier/controllerV2', () => ({
    getRequestStatus: jest.fn(),
}));

const dbPath = path.join(__dirname, '..', '.sql', 'verification-handlers-test.db');
process.env.DB_PATH = dbPath;

const controller = require('../functions/verifier/controllerV2');
const { initializeDatabase } = require('../database/connection');
const {
    createVerificationRequest,
    updateVerificationStatus,
    updateVerificationResults,
} = require('../functions/route_fns/verify/verificationDB');
const { getVerificationStatus } = require('../functions/route_fns/verify/verificationStatus');
const { getVerificationResults } = require('../functions/route_fns/verify/verificationResults');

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

describe('verification status and results handlers', () => {
    let db;

    beforeAll(() => {
        removeDatabaseFiles();
        db = initializeDatabase();
        global.databaseInstance = db;
    });

    beforeEach(() => {
        db.prepare('DELETE FROM csv_uploads').run();
        db.prepare('DELETE FROM verification_requests').run();
        controller.getRequestStatus.mockReset().mockResolvedValue(null);
    });

    afterAll(() => {
        if (db?.open) db.close();
        global.databaseInstance = null;
        removeDatabaseFiles();
    });

    test('returns 404 for an unknown request', async () => {
        const res = responseDouble();
        await getVerificationStatus(
            { params: { verification_request_id: 'missing' } },
            res,
        );

        expect(res.statusCode).toBe(404);
        expect(res.body.message).toBe('Verification request not found');
    });

    test('maps active controller state to progress metadata', async () => {
        await createVerificationRequest({
            verification_request_id: 'active',
            request_type: 'api',
            emails: ['one@example.com'],
        });
        await updateVerificationStatus('active', 'processing');
        controller.getRequestStatus.mockResolvedValue({
            status: 'processing',
            verifying: true,
            greylist_found: true,
            blacklist_found: false,
        });

        const res = responseDouble();
        await getVerificationStatus(
            { params: { verification_request_id: 'active' } },
            res,
        );

        expect(res.body).toMatchObject({
            success: true,
            data: {
                status: 'processing',
                progress_step: 'antiGreyListing',
                greylist_found: true,
            },
        });
    });

    test('returns paginated results for a completed request', async () => {
        await createVerificationRequest({
            verification_request_id: 'completed',
            request_type: 'api',
            emails: ['one@example.com', 'two@example.com'],
        });
        await updateVerificationResults('completed', [
            { email: 'one@example.com', status: 'valid', message: 'ok' },
            { email: 'two@example.com', status: 'invalid', message: 'bad' },
        ]);

        const res = responseDouble();
        await getVerificationResults(
            {
                params: { verification_request_id: 'completed' },
                query: { page: '2', per_page: '1' },
            },
            res,
        );

        expect(res.body.success).toBe(true);
        expect(res.body.data.results).toEqual([
            { email: 'two@example.com', status: 'invalid', message: 'bad' },
        ]);
        expect(res.body.data.pagination).toEqual({
            page: 2,
            per_page: 1,
            total: 2,
            total_pages: 2,
            has_more: false,
        });
    });
});
