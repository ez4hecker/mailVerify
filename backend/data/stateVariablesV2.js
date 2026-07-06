const { randomUUID } = require('crypto');
const { MX_DOMAIN, EM_DOMAIN } = require('./env');

const uuid = randomUUID(); // unique id of the server to check if the server restarted

// Standalone configuration (no cluster/SERVER_ID needed)
const stateVariables = {
	uuid, // When the uuid changes, will tell the controller that the code has been restarted
	ping_freq: 10,
	thread_num: 4,
	max_concurrent_groups: 15,
	get mx_domain() {
		return process.env.MX_DOMAIN || MX_DOMAIN;
	},
	get em_domain() {
		return process.env.EM_DOMAIN || EM_DOMAIN;
	},
	get sender_email() {
		return process.env.SENDER_EMAIL || `contact@${this.em_domain}`;
	},
};

module.exports = stateVariables;
