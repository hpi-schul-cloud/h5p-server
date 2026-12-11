/**
 * ESM-only packages (no CommonJS build) that are require()d at runtime. Jest's CommonJS runtime cannot
 * require() ES modules, so these packages must be transpiled to CommonJS by the transform below.
 */
const esmOnlyPackages = [
	'mime',
	'p-limit',
	'yocto-queue',
	'sanitize-html',
	'htmlparser2',
	'domhandler',
	'domelementtype',
	'domutils',
	'dom-serializer',
	'entities',
	'css-select',
	'css-what',
	'nth-check',
	'promise-breaker',
	// @lumieducation/h5p-server >= 11
	'flat',
	'https-proxy-agent',
	'agent-base',
	'proxy-agent-negotiate',
	// @lumieducation/h5p-svg-sanitizer >= 11 (jsdom >= 28)
	'@exodus/bytes',
	'parse5',
	'@asamuzakjp/css-color',
	'@asamuzakjp/generational-cache',
	'@csstools/color-helpers',
	'@csstools/css-calc',
	'@csstools/css-color-parser',
	'@csstools/css-parser-algorithms',
	'@csstools/css-tokenizer',
];

/** @type {import('jest').Config} */
module.exports = {
	extensionsToTreatAsEsm: ['.ts'],
	transformIgnorePatterns: [`/node_modules/(?!(${esmOnlyPackages.join('|')})/)`],
	transform: {
		// .mjs is needed for ESM-only packages that ship .mjs files (e.g. @csstools/*)
		'^.+\\.m?(t|j)s?$': ['@swc/jest'],
	},
	moduleFileExtensions: ['js', 'json', 'ts'],
	rootDir: 'src',
	testRegex: String.raw`.*\.spec\.ts$`,
	collectCoverageFrom: ['**/*.(t|j)s'],
	coverageDirectory: '../coverage',
	testEnvironment: 'node',
	moduleNameMapper: {
		// add ts-config path's here as regex
		'^@infra/(.*)$': '<rootDir>/infra/$1',
		'^@modules/(.*)$': '<rootDir>/modules/$1',
		'^@testing/(.*)$': '<rootDir>/testing/$1',
		'^@shared/(.*)$': '<rootDir>/shared/$1',
	},
	globalSetup: '<rootDir>/../scripts/testing/globalSetup.ts',
	globalTeardown: '<rootDir>/../scripts/testing/globalTeardown.ts',
};
