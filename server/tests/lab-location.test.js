require('dotenv').config();
const mongoose = require('mongoose');
const request = require('supertest');
const Lab = require('../src/models/Lab');
const Slot = require('../src/models/Slot');
const User = require('../src/models/User');
const { createApp } = require('../src/app');
const { signToken } = require('../src/lib/token');
const { OFFICIAL_LOCATIONS } = require('../src/config/locations');

const mongoUri = process.env.TEST_MONGODB_URI;

jest.setTimeout(30000);

describe('lab location uniqueness API', () => {
  let app;
  let admin;
  let token;
  let lab;
  let location;
  const suffix = Math.random().toString(36).slice(2, 10);

  beforeAll(async () => {
    if (!mongoUri) throw new Error('Set TEST_MONGODB_URI to a real MongoDB test database before running Jest');
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'jest-only-secret-long-enough-for-tests';
    await mongoose.connect(mongoUri);
    if (!mongoose.connection.db.databaseName.endsWith('_test')) {
      await mongoose.disconnect();
      throw new Error('TEST_MONGODB_URI must point to a database whose name ends in _test');
    }
    await Promise.all([Lab.init(), User.init()]);
    app = createApp();
  });

  beforeEach(async () => {
    location = null;
    for (const candidate of OFFICIAL_LOCATIONS) {
      if (!(await Lab.exists({ location: candidate }))) {
        location = candidate;
        break;
      }
    }
    if (!location) throw new Error('No unused official room is available in the test database');
    admin = await User.create({
      name: 'Location Test Admin',
      email: `location-admin-${suffix}@test.invalid`,
      passwordHash: 'not-used-by-token-test',
      role: 'admin',
    });
    token = `Bearer ${signToken(admin)}`;
  });

  afterEach(async () => {
    if (lab) await Slot.deleteMany({ labId: lab._id });
    if (lab) await Lab.deleteOne({ _id: lab._id });
    if (admin) await User.deleteOne({ _id: admin._id });
    lab = null;
    admin = null;
  });

  afterAll(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });

  test('requires an official room location', async () => {
    const response = await request(app)
      .post('/api/v1/labs')
      .set('Authorization', token)
      .send({ name: 'No Location Lab', code: `NL-${suffix}` });

    expect(response.status).toBe(422);
    expect(response.body.error).toBe('LOCATION_REQUIRED_OR_INVALID');
  });

  test('rejects a second lab at the same room despite case and extra whitespace', async () => {
    const first = await request(app)
      .post('/api/v1/labs')
      .set('Authorization', token)
      .send({ name: 'First Location Lab', code: `L1-${suffix}`, location });
    expect(first.status).toBe(201);
    lab = first.body.lab;

    const differentlyFormatted = location.toUpperCase().replace(/ /g, '  ');
    const second = await request(app)
      .post('/api/v1/labs')
      .set('Authorization', token)
      .send({ name: 'Second Location Lab', code: `L2-${suffix}`, location: `  ${differentlyFormatted}  ` });

    expect(second.status).toBe(409);
    expect(second.body.error).toBe('LOCATION_ALREADY_ASSIGNED');
    expect(second.body.message).toMatch(/already assigned/i);
  });

  test('allows bulk period creation beyond the authentication rate limit', async () => {
    const createdLab = await Lab.create({
      name: 'Bulk Schedule Lab',
      code: `BULK-${suffix}`,
      location,
    });
    lab = createdLab;

    const results = await Promise.all(
      Array.from({ length: 11 }, (_, index) =>
        request(app)
          .post(`/api/v1/labs/${createdLab.id}/slots`)
          .set('Authorization', token)
          .send({ date: `2099-02-${String(index + 1).padStart(2, '0')}`, period: 1 }),
      ),
    );

    expect(results.map((result) => result.status)).toEqual(Array(11).fill(201));
  });
});
