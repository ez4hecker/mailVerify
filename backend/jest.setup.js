require('dotenv').config({ path: '.env.test', quiet: true });

process.env.NODE_ENV = 'test';
process.env.PORT = '5001';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.DB_PATH = '.sql/jest-default.db';
process.env.CORS_ORIGIN = 'http://localhost:3000';
process.env.MX_DOMAIN = 'growthinfi.com';
process.env.EM_DOMAIN = 'growthinfi.com';

jest.setTimeout(10000);
