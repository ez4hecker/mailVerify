const SMTPVerificationSC = require('../functions/verifier/utils/smtpVerificationSC');

describe('SMTPVerificationSC sender identity', () => {
	const originalSenderEmail = process.env.SENDER_EMAIL;
	const originalEmDomain = process.env.EM_DOMAIN;

	afterEach(() => {
		if (originalSenderEmail === undefined) {
			delete process.env.SENDER_EMAIL;
		} else {
			process.env.SENDER_EMAIL = originalSenderEmail;
		}

		if (originalEmDomain === undefined) {
			delete process.env.EM_DOMAIN;
		} else {
			process.env.EM_DOMAIN = originalEmDomain;
		}
	});

	test('uses configured sender email as MAIL FROM identity', () => {
		process.env.SENDER_EMAIL = 'verify@growthinfi.com';
		process.env.EM_DOMAIN = 'growthinfi.com';

		const smtp = new SMTPVerificationSC();

		expect(smtp.fromAddr).toBe('verify@growthinfi.com');
	});

	test('falls back to contact at sender domain when sender email is missing', () => {
		delete process.env.SENDER_EMAIL;
		process.env.EM_DOMAIN = 'growthinfi.com';

		const smtp = new SMTPVerificationSC();

		expect(smtp.fromAddr).toBe('contact@growthinfi.com');
	});
});
