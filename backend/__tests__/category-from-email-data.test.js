const categoryFromEmailData = require('../functions/verifier/utils/categoryFromEmailData');

function baseEmail(overrides = {}) {
	return {
		email: 'person@example.com',
		reachable: 'unknown',
		smtp: {
			host_exists: true,
			full_inbox: false,
			catch_all: false,
			deliverable: false,
			disabled: false,
		},
		disposable: false,
		error: false,
		error_msg: '',
		error_details: '',
		...overrides,
	};
}

describe('categoryFromEmailData', () => {
	test('marks deliverable non-catch-all email as valid', () => {
		const result = categoryFromEmailData(
			baseEmail({
				reachable: 'yes',
				smtp: {
					host_exists: true,
					full_inbox: false,
					catch_all: false,
					deliverable: true,
					disabled: false,
				},
			})
		);

		expect(result).toEqual({
			email: 'person@example.com',
			status: 'valid',
			reason: 'This is a valid email address!',
		});
	});

	test('marks explicit unknown-recipient SMTP responses as invalid', () => {
		const result = categoryFromEmailData(
			baseEmail({
				error: true,
				error_msg: 'Permanent failure',
				error_details: '550 5.1.1 user unknown',
			})
		);

		expect(result.status).toBe('invalid');
		expect(result.reason).toBe('Recipient mail server says this mailbox does not exist.');
	});

	test('marks relay/probe blocked SMTP responses as unverifiable, not invalid', () => {
		const result = categoryFromEmailData(
			baseEmail({
				error: true,
				error_msg: 'Relay not permitted',
				error_details: '550 relay not permitted',
			})
		);

		expect(result.status).toBe('unverifiable');
		expect(result.reason).toBe('The mail server blocked the verification probe.');
	});

	test('shows a specific reason for dynamic IP or reputation blocks', () => {
		const result = categoryFromEmailData(
			baseEmail({
				error: true,
				error_msg: 'Mail rejected by Zoho Mail for policy reasons',
				error_details:
					"550 Mail rejected by <Zoho Mail> for policy reasons. We generally do not accept email from dynamic IP's as they are typically used to deliver unauthenticated SMTP e-mail. http://www.spamhaus.org maintains lists of dynamic and residential IP addresses.",
			})
		);

		expect(result.status).toBe('unverifiable');
		expect(result.reason).toBe(
			'The recipient mail server rejected this network/IP as dynamic, residential, or reputation-blocked.'
		);
	});

	test('marks generic SMTP probe failures as unverifiable, not invalid', () => {
		const result = categoryFromEmailData(
			baseEmail({
				error: true,
				error_msg: 'Mail server is unavailable',
				error_details: '550 requested action not taken',
			})
		);

		expect(result.status).toBe('unverifiable');
		expect(result.reason).toBe("This email couldn't be verified!");
	});
});
