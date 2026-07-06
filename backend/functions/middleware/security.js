/**
 * Security middleware for headers and CORS
 * Minimal security configuration for dev environment
 */

const helmet = require('helmet');
const cors = require('cors');

// Import environment variables
const { CORS_ORIGIN } = require('../../data/env');

const allowedOrigins = CORS_ORIGIN
	.split(',')
	.map(origin => origin.trim())
	.filter(Boolean);

// Security headers configuration

/**
 * Configure helmet for security headers
 */
const helmetConfig = /** @type {import('express').RequestHandler} */ (
	/** @type {any} */ (helmet)({
		contentSecurityPolicy: {
			directives: {
				defaultSrc: ["'self'"],
				styleSrc: ["'self'", "'unsafe-inline'"],
				scriptSrc: ["'self'"],
				imgSrc: ["'self'", 'data:', 'https:'],
				connectSrc: ["'self'"],
				fontSrc: ["'self'"],
				objectSrc: ["'none'"],
				mediaSrc: ["'self'"],
				frameSrc: ["'none'"],
			},
		},
		crossOriginEmbedderPolicy: false,
	})
);


// CORS configuration

/**
 * Configure CORS for cross-origin requests
 */
const corsConfig = cors({
	origin(origin, callback) {
		// Allow same-origin/server-to-server requests that do not send an Origin header.
		if (!origin || allowedOrigins.includes(origin)) {
			return callback(null, true);
		}

		return callback(new Error('Not allowed by CORS'));
	},
	credentials: true,
	optionsSuccessStatus: 200,
	allowedHeaders: ['Content-Type', 'Authorization'],
	exposedHeaders: ['Content-Type'],
	methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
});


// Export middleware and configurations
module.exports = {
	// Security headers and CORS
	helmetConfig,
	corsConfig,
};
