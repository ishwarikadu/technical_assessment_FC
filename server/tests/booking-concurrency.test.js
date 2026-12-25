require('dotenv').config();
const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const request = require('supertest');
const User = require('../src/models/User');
const Lab = require('../src/models/Lab');
const Slot = require('../src/models/Slot');
const { createApp } = require('../src/app');
const { signToken } = require('../src/lib/token');

const mongoUri = process.env.TEST_MONGODB_URI;

jest.setTimeout(30000);

describe('real MongoDB booking concurrency', () => {
  let app;
  let lab;
  let slot;
  let students;
  let testId;

  beforeAll(async () => {
    if (!mongoUri) throw new Error('Set TEST_MONGODB_URI to a real MongoDB test database before running Jest');
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'jest-only-secret-long-enough-for-tests';
    await mongoose.connect(mongoUri);
    if (!mongoose.connection.db.databaseName.endsWith('_test')) {
      await mongoose.disconnect();
      throw new Error('TEST_MONGODB_URI must point to a database whose name ends in _test');
    }
    await Promise.all([User.init(), Lab.init(), Slot.init()]);
    app = createApp();
  });

  beforeEach(async () => {
    testId = randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
    lab = await Lab.create({
      name: 'Concurrency Lab',
      code: `R${testId}`,
      location: 'Block C - Room 302',
    });
    slot = await Slot.create({ labId: lab._id, date: '2099-01-15', period: 1 });
    students = await User.create(
      Array.from({ length: 20 }, (_, index) => ({
        name: `Student ${index + 1}`,
        email: `student${index + 1}-${testId}@test.invalid`,
        passwordHash: 'not-used-by-token-test',
        role: 'student',
      })),
    );
  });

  afterAll(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });

  afterEach(async () => {
    if (slot) await Slot.deleteOne({ _id: slot._id });
    if (lab) await Lab.deleteOne({ _id: lab._id });
    if (students?.length) await User.deleteMany({ _id: { $in: students.map((student) => student._id) } });
  });

  test('exactly one of 20 concurrent bookings owns the slot', async () => {
    const results = await Promise.all(
      students.map((student) =>
        request(app)
          .post(`/api/v1/slots/${slot.id}/book`)
          .set('Authorization', `Bearer ${signToken(student)}`),
      ),
    );
    const successes = results.filter((result) => result.status === 201);
    const conflicts = results.filter((result) => result.status === 409);

    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(19);
    const stored = await Slot.findById(slot.id);
    expect(stored.bookedBy).toBeTruthy();
    expect(stored.waitlist).toHaveLength(0);
    expect(students.some((student) => student._id.equals(stored.bookedBy))).toBe(true);
    expect(successes[0].body.slot.isBookedByMe).toBe(true);
    expect(successes[0].body.slot).not.toHaveProperty('bookedBy');
  });

  test('cancellation promotes the FIFO head and leaves the remaining waiter queued', async () => {
    const [studentA, studentB, studentC] = students;
    const tokenFor = (student) => `Bearer ${signToken(student)}`;

    const booking = await request(app)
      .post(`/api/v1/slots/${slot.id}/book`)
      .set('Authorization', tokenFor(studentA));
    const waitlistB = await request(app)
      .post(`/api/v1/slots/${slot.id}/waitlist`)
      .set('Authorization', tokenFor(studentB));
    const waitlistC = await request(app)
      .post(`/api/v1/slots/${slot.id}/waitlist`)
      .set('Authorization', tokenFor(studentC));
    const cancellation = await request(app)
      .delete(`/api/v1/slots/${slot.id}/book`)
      .set('Authorization', tokenFor(studentA));

    expect(booking.status).toBe(201);
    expect(waitlistB.status).toBe(200);
    expect(waitlistC.status).toBe(200);
    expect(cancellation.status).toBe(200);

    const stored = await Slot.findById(slot.id);
    expect(stored.bookedBy.equals(studentB._id)).toBe(true);
    expect(stored.waitlist.map(String)).toEqual([String(studentC._id)]);
    expect(cancellation.body.slot.isBooked).toBe(true);
    expect(cancellation.body.slot.waitlistCount).toBe(1);
  });
});
