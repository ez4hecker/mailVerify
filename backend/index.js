/**
 * Main entry point for the backend application
 * Express server with authentication system integration
 */
// Initialize logging and verification workers
require('./functions/logging/logger');
require('./functions/staging/queue');
require('./functions/verifier/controllerV2');
const express = require('express');
const session = require('express-session');
const Database = require('better-sqlite3');
const SQLiteStore = require('better-sqlite3-session-store')(session);
const path = require('path');
const { validateEnvironment, PORT, SESSION_SECRET, SESSION_MAX_AGE, DB_PATH } = require('./data/env');
const { initializeDatabase } = require('./database/connection');
const { helmetConfig, corsConfig } = require('./functions/middleware/security');
const passport = require('./functions/middleware/passport');
const authRoutes = require('./routes/api/auth-simple');
const verifierRoutes = require('./routes/api/verifier');
const apiKeysRoutes = require('./routes/api/api-keys');
const settingsRoutes = require('./routes/api/settings');

// Validate environment variables on startup
validateEnvironment();

// Server configuration
const port = PORT;
const app = express();

// Initialize database on startup

/**
 * Initialize database and create tables
 * @returns {void}
 */
function initializeApp() {
	try {
		// Initialize database connection and create tables
		initializeDatabase();
		console.log('Database initialization completed');
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		console.error('App initialization failed:', errorMessage);
		throw error;
	} finally {
		console.debug('App initialization process completed');
	}
}


/**
 * Reset only the temporary Express session table when an older session-store
 * schema is present. Login sessions can be safely discarded; auth data lives in
 * the main user/API-key tables and is not touched here.
 * @param {import('better-sqlite3').Database} sessionDb
 * @returns {void}
 */
function ensureSessionStoreSchema(sessionDb) {
	const existing = sessionDb
		.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sessions'")
		.get();

	if (!existing) {
		return;
	}

	const columns = /** @type {Array<{name: string}>} */ (
		sessionDb.prepare('PRAGMA table_info(sessions)').all()
	).map((column) => column.name);
	const hasExpectedSchema = columns.includes('sid') && columns.includes('sess') && columns.includes('expire');

	if (!hasExpectedSchema) {
		console.warn('Resetting legacy sessions table to match the active session store schema');
		sessionDb.exec('DROP TABLE IF EXISTS sessions');
	}
}
// Apply global middleware

/**
 * Setup middleware for the Express application
 * @returns {void}
 */
function setupMiddleware() {
	try {
		// Trust proxy - set to 1 for single proxy (more secure than true)
		// If behind multiple proxies, set to the number of proxies
		app.set('trust proxy', 1);

		// Security headers
		app.use(helmetConfig);

		// CORS configuration
		app.use(corsConfig);

		// Note: Rate limiting is now applied per-route basis for sensitive endpoints only

		// Body parsing middleware
		app.use(express.json({ limit: '10mb' }));
		app.use(express.urlencoded({ extended: true, limit: '10mb' }));

		// Session middleware
		const sessionDb = new Database(path.join(path.dirname(DB_PATH), 'sessions.db'));
		ensureSessionStoreSchema(sessionDb);

		app.use(
			session({
				store: new SQLiteStore({
					client: sessionDb,
					expired: {
						clear: true,
						intervalMs: 15 * 60 * 1000,
					},
				}),
				secret: SESSION_SECRET,
				resave: false,
				saveUninitialized: false,
				name: 'connect.sid',
				cookie: {
					maxAge: SESSION_MAX_AGE,
					httpOnly: true,
					secure: false, // Set to false for local development (even if served over HTTP)
					sameSite: 'lax',
					path: '/',
				},
			})
		);

		// Passport authentication middleware
		app.use(passport.initialize());
		app.use(passport.session());

		// Request logging middleware
		app.use((req, res, next) => {
			console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
			next();
		});

		console.log('Middleware setup completed');
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		console.error('Middleware setup failed:', errorMessage);
		throw error;
	} finally {
		console.debug('Middleware setup process completed');
	}
}

// Setup API routes

/**
 * Configure API routes
 * @returns {void}
 */
function setupRoutes() {
	try {
		// Authentication routes (simple, no database)
		app.use('/api/auth', authRoutes);

		// Verifier routes
		app.use('/api/verifier', verifierRoutes);

		// Local desktop settings routes
		app.use('/api/settings', settingsRoutes);

		// API Keys routes
		app.use('/api/api-keys', apiKeysRoutes);

		// API health check
		app.get('/api/health', (req, res) => {
			res.json({
				success: true,
				message: 'API is healthy',
				services: {
					database: 'connected',
					authentication: 'active',
					settings: 'active',
					verifier: 'active',
					apiKeys: 'active',
				},
				timestamp: new Date().toISOString(),
			});
		});

		// 404 handler for unknown routes. This service is API-only in production;
		// the user-facing frontend is hosted separately.
		app.use((req, res) => {
			if (req.path.startsWith('/api/')) {
				res.status(404).json({
					success: false,
					message: 'API endpoint not found',
					path: req.originalUrl,
				});
			} else {
				res.status(404).json({
					success: false,
					message: 'Not found',
					path: req.originalUrl,
				});
			}
		});

		console.log('Routes setup completed');
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		console.error('Routes setup failed:', errorMessage);
		throw error;
	} finally {
		console.debug('Routes setup process completed');
	}
}

// Global error handler

/**
 * Setup global error handling middleware
 * @returns {void}
 */
function setupErrorHandler() {
	try {
		app.use((error, req, res, next) => {
			const errorMessage = error instanceof Error ? error.message : String(error);
			console.error('Global error:', errorMessage);

			res.status(500).json({
				success: false,
				message: 'Internal server error',
				timestamp: new Date().toISOString(),
			});
		});

		console.log('Error handler setup completed');
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		console.error('Error handler setup failed:', errorMessage);
		throw error;
	} finally {
		console.debug('Error handler setup process completed');
	}
}

// Start server function with proper error handling

/**
 * Start the Express server
 * @returns {void}
 */
function startServer() {
	try {
		// Initialize application components
		initializeApp();
		setupMiddleware();
		setupRoutes();
		setupErrorHandler();

		// Start the server
		app.listen(port, () => {
			console.log(`\nðŸš€ Server is running on port ${port}`);
			console.log(`ðŸŽžï¸ Frontend is running on: http://localhost:${port}`);
			console.log(`ðŸ“š API Documentation: http://localhost:${port}/api/health`);
			console.log(`ðŸ” Authentication API: http://localhost:${port}/api/auth/health`);
			console.log(`âš™ï¸  Settings API: http://localhost:${port}/api/settings/health`);
			console.log(`ðŸ“§ Verifier API: http://localhost:${port}/api/verifier/health`);
			console.log(`ðŸ”‘ API Keys API: http://localhost:${port}/api/api-keys`);
			console.log(`âš¡ Environment: ${process.env.NODE_ENV || 'development'}\n`);
		});
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		console.error('Server startup failed:', errorMessage);
		throw error;
	} finally {
		console.debug('Server startup process completed');
	}
}

// Graceful shutdown handling

/**
 * Handle graceful shutdown
 * @returns {void}
 */
function setupGracefulShutdown() {
	try {
		process.on('SIGTERM', () => {
			console.log('SIGTERM received, shutting down gracefully');
			process.exit(0);
		});

		process.on('SIGINT', () => {
			console.log('SIGINT received, shutting down gracefully');
			process.exit(0);
		});
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		console.error('Graceful shutdown setup failed:', errorMessage);
		throw error;
	} finally {
		console.debug('Graceful shutdown setup process completed');
	}
}

// Initialize graceful shutdown and start the server
setupGracefulShutdown();
startServer();
