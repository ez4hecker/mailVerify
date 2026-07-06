const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '..', '.sql', 'verification-db-current-test.db');
process.env.DB_PATH = dbPath;

const { initializeDatabase } = require('../database/connection');
const {
    createVerificationRequest,
    updateVerificationStatus,
    updateVerificationResults,
    getVerificationRequest,
    getUserVerificationHistory,
    getVerificationResultsPaginated,
} = require('../functions/route_fns/verify/verificationDB');

function removeDatabaseFiles() {
    for (const suffix of ['', '-shm', '-wal']) {
        const file = `${dbPath}${suffix}`;
        if (fs.existsSync(file)) fs.unlinkSync(file);
    }
}

describe('verification database (single-user schema)', () => {
    let db;

    beforeAll(() => {
        removeDatabaseFiles();
        db = initializeDatabase();
        global.databaseInstance = db;
    });

    afterEach(() => {
        db.prepare('DELETE FROM csv_uploads').run();
        db.prepare('DELETE FROM verification_requests').run();
    });

    afterAll(() => {
        if (db?.open) db.close();
        global.databaseInstance = null;
        removeDatabaseFiles();
    });

    test('creates only the current service tables', () => {
        const tables = db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
            .all()
            .map(({ name }) => name);

        expect(tables).toEqual(expect.arrayContaining([
            'verification_requests',
            'csv_uploads',
            'api_keys',
        ]));
        expect(tables).not.toContain('users');
    });

    test('creates and retrieves a verification request without user ownership', async () => {
        const created = await createVerificationRequest({
            verification_request_id: 'request-1',
            request_type: 'api',
            emails: ['one@example.com', 'two@example.com'],
        });

        expect(created.success).toBe(true);
        expect(await getVerificationRequest('request-1')).toMatchObject({
            verification_request_id: 'request-1',
            request_type: 'api',
            emails: ['one@example.com', 'two@example.com'],
            status: 'pending',
        });
    });

    test('rejects duplicate request IDs without throwing', async () => {
        const request = {
            verification_request_id: 'duplicate',
            request_type: 'single',
            emails: ['one@example.com'],
        };

        expect((await createVerificationRequest(request)).success).toBe(true);
        expect((await createVerificationRequest(request)).success).toBe(false);
    });

    test('stores completion results and calculated statistics', async () => {
        await createVerificationRequest({
            verification_request_id: 'completed',
            request_type: 'api',
            emails: ['valid@example.com', 'catchall@example.com', 'bad@example.com'],
        });

        await updateVerificationStatus('completed', 'processing');
        await updateVerificationResults('completed', [
            { email: 'valid@example.com', status: 'valid', message: 'Deliverable' },
            { email: 'catchall@example.com', status: 'catch-all', message: 'Catch-all' },
            { email: 'bad@example.com', status: 'invalid', message: 'Rejected' },
        ]);

        const request = await getVerificationRequest('completed');
        expect(request.status).toBe('completed');
        expect(request.statistics).toEqual({ valid: 1, invalid: 1, catch_all: 1, unknown: 0 });
        expect(request.emails).toHaveLength(3);
        expect(request.completed_at).toEqual(expect.any(Number));
    });

    test('paginates completed results in the database', async () => {
        await createVerificationRequest({
            verification_request_id: 'paged-results',
            request_type: 'api',
            emails: ['a@example.com', 'b@example.com', 'c@example.com'],
        });
        await updateVerificationResults('paged-results', [
            { email: 'a@example.com', status: 'valid', message: 'ok' },
            { email: 'b@example.com', status: 'invalid', message: 'bad' },
            { email: 'c@example.com', status: 'unknown', message: 'unknown' },
        ]);

        const page = await getVerificationResultsPaginated('paged-results', 2, 2);
        expect(page.total).toBe(3);
        expect(page.results).toEqual([
            { email: 'c@example.com', status: 'unknown', message: 'unknown' },
        ]);
    });

    test('filters and paginates verification history', async () => {
        for (const id of ['history-1', 'history-2', 'history-3']) {
            await createVerificationRequest({
                verification_request_id: id,
                request_type: id === 'history-3' ? 'single' : 'api',
                emails: [`${id}@example.com`],
            });
            await updateVerificationStatus(id, id === 'history-1' ? 'completed' : 'processing');
        }

        const history = await getUserVerificationHistory({
            page: 1,
            per_page: 1,
            request_type: 'api',
            status: 'processing',
        });

        expect(history.total).toBe(1);
        expect(history.requests).toHaveLength(1);
        expect(history.requests[0].verification_request_id).toBe('history-2');
    });
});
