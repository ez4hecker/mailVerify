const fs = require('fs');
const path = require('path');

jest.mock('../functions/staging/queue', () => ({ add: jest.fn() }));

const dbPath = path.join(__dirname, '..', '.sql', 'bulk-csv-current-test.db');
const csvPath = path.join(__dirname, '..', 'csv', 'bulk-csv-current-test.csv');
process.env.DB_PATH = dbPath;

const queue = require('../functions/staging/queue');
const { initializeDatabase } = require('../database/connection');
const { submitCSVVerification } = require('../functions/route_fns/verify/bulkCSVVerification');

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

describe('bulk CSV submission (single-user schema)', () => {
    let db;

    beforeAll(() => {
        removeDatabaseFiles();
        db = initializeDatabase();
        global.databaseInstance = db;
        fs.mkdirSync(path.dirname(csvPath), { recursive: true });
    });

    beforeEach(() => {
        db.prepare('DELETE FROM csv_uploads').run();
        db.prepare('DELETE FROM verification_requests').run();
        queue.add.mockReset().mockResolvedValue({ success: true });
        fs.writeFileSync(csvPath, 'Email,Name\none@example.com,One\ntwo@example.com,Two\n');
    });

    afterAll(() => {
        if (db?.open) db.close();
        global.databaseInstance = null;
        if (fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
        removeDatabaseFiles();
    });

    test('requires an upload ID and column index', async () => {
        const res = responseDouble();
        await submitCSVVerification({ body: {} }, res);

        expect(res.statusCode).toBe(400);
        expect(res.body.message).toBe('CSV upload ID and email column index are required');
    });

    test('returns 404 for an unknown upload', async () => {
        const res = responseDouble();
        await submitCSVVerification(
            { body: { csv_upload_id: 'missing', email_column_index: 0 } },
            res,
        );

        expect(res.statusCode).toBe(404);
        expect(res.body.message).toBe('CSV upload not found');
    });

    test('extracts emails, links the upload, and queues verification', async () => {
        const now = Date.now();
        db.prepare(`
            INSERT INTO csv_uploads (
                csv_upload_id, original_filename, file_path, file_size,
                has_header, headers, row_count, column_count, preview_data,
                upload_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            'upload-1',
            'contacts.csv',
            csvPath,
            fs.statSync(csvPath).size,
            1,
            JSON.stringify(['Email', 'Name']),
            2,
            2,
            JSON.stringify([]),
            'ready',
            now,
            now,
        );

        const res = responseDouble();
        await submitCSVVerification(
            { body: { csv_upload_id: 'upload-1', email_column_index: 0 } },
            res,
        );

        expect(res.statusCode).toBe(200);
        expect(res.body).toMatchObject({
            success: true,
            data: {
                csv_upload_id: 'upload-1',
                verification_status: 'processing',
                total_emails: 2,
            },
        });
        expect(queue.add).toHaveBeenCalledWith({
            request_id: res.body.data.verification_request_id,
            emails: ['one@example.com', 'two@example.com'],
            response_url: '',
        });

        const upload = db.prepare('SELECT * FROM csv_uploads WHERE csv_upload_id = ?').get('upload-1');
        expect(upload.upload_status).toBe('submitted');
        expect(upload.selected_email_column).toBe('Email');
    });
});
