const { jest: integrationConfig } = require('./package.json');

module.exports = {
  ...integrationConfig,
  testMatch: ['<rootDir>/tests/*.test.js', '<rootDir>/tests/integration/**/*.test.js'],
};
