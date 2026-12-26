const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const pool = require('../../config/database');
const AuthController = require('../../controllers/AuthController');
const { authenticateToken } = require('../../middleware/auth');
const errorHandler = require('../../middleware/errorHandler');

const token = 'synthetic-test-token';
const email = 'invalid-synthetic-test-email';
const password = 'x42';
const name = 'Fictional Test User';

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('auth validation errors return field metadata but never log or echo raw field values', async (t) => {
  const logs = t.mock.method(console, 'log', () => {});
  const errors = t.mock.method(console, 'error', () => {});
  const req = { body: { email, password, name, userType: 'patient' } };
  for (const validator of AuthController.getRegisterValidation()) await validator.run(req);
  const res = responseRecorder();

  AuthController.handleValidationErrors(req, res, () => assert.fail('invalid credentials accepted'));

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'Validation failed');
  assert.equal(res.body.success, false);
  assert.ok(res.body.details.some((item) => item.path === 'password'));
  for (const item of res.body.details) assert.equal(Object.hasOwn(item, 'value'), false);
  for (const value of [email, password, name]) assert.ok(!JSON.stringify(res.body).includes(value));
  assert.equal(logs.mock.calls.length, 0);
  assert.equal(errors.mock.calls.length, 0);
});

test('authentication middleware logs only a generic failure on an unexpected database error', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  t.mock.method(jwt, 'verify', () => ({ userId: 'synthetic-id' }));
  t.mock.method(pool, 'query', async () => { throw new Error('synthetic db error ' + token); });
  const res = responseRecorder();
  await authenticateToken({ headers: { authorization: 'Bearer ' + token } }, res,
    () => assert.fail('failed auth unexpectedly continued'));

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: 'Authentication failed', message: 'Internal server error' });
  assert.deepEqual(errors.mock.calls.map((call) => call.arguments), [['Authentication middleware failed']]);
});

test('global auth-route error logging omits raw errors and request URLs', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const req = {
    originalUrl: '/api/auth/register?example=' + token, url: '/register', method: 'POST',
  };
  const err = Object.assign(new Error('synthetic failure ' + email + ' ' + password), { status: 400 });
  const res = responseRecorder();
  errorHandler(err, req, res, () => assert.fail('error unexpectedly continued'));

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(errors.mock.calls.length, 1);
  const [message, metadata] = errors.mock.calls[0].arguments;
  assert.equal(message, 'Authentication request failed');
  assert.deepEqual(Object.keys(metadata).sort(), ['method', 'timestamp']);
  assert.equal(metadata.method, 'POST');
});
