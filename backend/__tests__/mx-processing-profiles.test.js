const MXProcessingProfiles = require('../functions/verifier/utils/mxProcessingProfiles');

describe('MXProcessingProfiles', () => {
	test('includes the conservative business profile returned by the MX classifier', () => {
		const profiles = new MXProcessingProfiles();
		const config = profiles.getProcessingConfig('business_smtp_conservative');

		expect(config.batchSize).toBeGreaterThan(1);
		expect(config.parallelConnections).toBeGreaterThan(1);
		expect(config.delayBetweenBatches).toBeLessThan(3000);
	});
});
