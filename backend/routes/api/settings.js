const express = require('express');
const {
	readSettings,
	writeSettings,
	hasSenderIdentity,
	isDesktopMode,
} = require('../../data/desktopSettings');
const { isAuthenticated } = require('../../functions/middleware/authenticate');

const router = express.Router();

router.use(isAuthenticated);

router.get('/', (_req, res) => {
	const settings = readSettings();
	res.json({
		success: true,
		data: {
			desktopMode: isDesktopMode,
			setupComplete: hasSenderIdentity(),
			senderDomain: settings.senderDomain,
			senderEmail: settings.senderEmail,
		},
	});
});

router.put('/', (req, res) => {
	const { senderDomain, senderEmail } = req.body || {};

	if (!senderDomain || typeof senderDomain !== 'string') {
		return res.status(400).json({
			success: false,
			message: 'Sender domain is required',
		});
	}

	if (!senderEmail || typeof senderEmail !== 'string' || !senderEmail.includes('@')) {
		return res.status(400).json({
			success: false,
			message: 'A valid sender email is required',
		});
	}

	const settings = writeSettings({ senderDomain, senderEmail });

	return res.json({
		success: true,
		data: {
			desktopMode: isDesktopMode,
			setupComplete: settings.setupComplete,
			senderDomain: settings.senderDomain,
			senderEmail: settings.senderEmail,
		},
	});
});

module.exports = router;
