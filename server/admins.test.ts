import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAdminLogin, parseAdminLogins } from './admins.ts';

test('parses a single admin login', () => {
	assert.deepEqual(parseAdminLogins('AkarinLiu'), ['akarinliu']);
});

test('parses multiple comma-separated admin logins', () => {
	assert.deepEqual(parseAdminLogins('AkarinLiu, SomeOther, third-user'), ['akarinliu', 'someother', 'third-user']);
});

test('drops empty entries and trims whitespace', () => {
	assert.deepEqual(parseAdminLogins(' a , , b ,'), ['a', 'b']);
});

test('returns no admins when the variable is unset or empty', () => {
	assert.deepEqual(parseAdminLogins(undefined), []);
	assert.deepEqual(parseAdminLogins(null), []);
	assert.deepEqual(parseAdminLogins(''), []);
	assert.deepEqual(parseAdminLogins(' , '), []);
});

test('matches admins case-insensitively', () => {
	assert.equal(isAdminLogin('AkarinLiu,OtherAdmin', 'otheradmin'), true);
	assert.equal(isAdminLogin('AkarinLiu,OtherAdmin', 'AKARINLIU'), true);
	assert.equal(isAdminLogin('AkarinLiu,OtherAdmin', 'someone'), false);
});

test('no one is an admin when the variable is unset or empty', () => {
	assert.equal(isAdminLogin(undefined, 'akarinliu'), false);
	assert.equal(isAdminLogin('', 'akarinliu'), false);
	assert.equal(isAdminLogin(' , ', 'akarinliu'), false);
});
