const fs = require('fs');
const path = require('path');

const isDesktopMode = process.env.EMAIL_VERIFIER_DESKTOP === 'true';

function getAppDataDir() {
	const configuredDir = process.env.EMAIL_VERIFIER_APP_DATA_DIR;
	if (configuredDir) return configuredDir;

	return path.join(__dirname, '..');
}

function ensureDir(dirPath) {
	if (!fs.existsSync(dirPath)) {
		fs.mkdirSync(dirPath, { recursive: true });
	}
}

function getSettingsPath() {
	const settingsDir = path.join(getAppDataDir(), 'settings');
	ensureDir(settingsDir);
	return path.join(settingsDir, 'settings.json');
}

function readSettings() {
	if (!isDesktopMode) {
		return {
			senderDomain: process.env.MX_DOMAIN || '',
			senderEmail: process.env.SENDER_EMAIL || '',
			senderEmailDomain: process.env.EM_DOMAIN || '',
			setupComplete: Boolean(process.env.MX_DOMAIN && process.env.EM_DOMAIN),
		};
	}

	const settingsPath = getSettingsPath();
	if (!fs.existsSync(settingsPath)) {
		return {
			senderDomain: '',
			senderEmail: '',
			senderEmailDomain: '',
			setupComplete: false,
		};
	}

	try {
		const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
		return {
			senderDomain: parsed.senderDomain || '',
			senderEmail: parsed.senderEmail || '',
			senderEmailDomain: parsed.senderEmailDomain || '',
			setupComplete: Boolean(parsed.setupComplete),
		};
	} catch (error) {
		console.error('Failed to read desktop settings:', error instanceof Error ? error.message : String(error));
		return {
			senderDomain: '',
			senderEmail: '',
			senderEmailDomain: '',
			setupComplete: false,
		};
	}
}

function getDomainFromEmail(email) {
	const atIndex = email.lastIndexOf('@');
	if (atIndex === -1) return '';
	return email.slice(atIndex + 1).trim().toLowerCase();
}

function normalizeSettings(input) {
	const senderDomain = String(input.senderDomain || '').trim().toLowerCase();
	const senderEmail = String(input.senderEmail || '').trim().toLowerCase();
	const senderEmailDomain = getDomainFromEmail(senderEmail);

	return {
		senderDomain,
		senderEmail,
		senderEmailDomain,
		setupComplete: Boolean(senderDomain && senderEmailDomain),
		updatedAt: new Date().toISOString(),
	};
}

function writeSettings(input) {
	const nextSettings = normalizeSettings(input);
	const settingsPath = getSettingsPath();
	fs.writeFileSync(settingsPath, JSON.stringify(nextSettings, null, 2), 'utf8');
	applySettingsToProcess(nextSettings);
	return nextSettings;
}

function applySettingsToProcess(settings = readSettings()) {
	if (settings.senderDomain) {
		process.env.MX_DOMAIN = settings.senderDomain;
	}

	if (settings.senderEmailDomain) {
		process.env.EM_DOMAIN = settings.senderEmailDomain;
	}

	if (settings.senderEmail) {
		process.env.SENDER_EMAIL = settings.senderEmail;
	}
}

function hasSenderIdentity() {
	const settings = readSettings();
	return Boolean(settings.senderDomain && settings.senderEmailDomain);
}

module.exports = {
	isDesktopMode,
	getAppDataDir,
	readSettings,
	writeSettings,
	applySettingsToProcess,
	hasSenderIdentity,
};
