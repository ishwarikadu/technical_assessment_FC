const request = require('supertest');
const { createApp } = require('../src/app');
const { assertJwtSecret } = require('../src/config/security');
const { slotView } = require('../src/lib/slotView');

describe('backend security safeguards', () => {
  test('rejects short and example JWT secrets', () => {
    expect(() => assertJwtSecret('short-secret')).toThrow();
    expect(() => assertJwtSecret('replace-this-with-a-long-random-secret')).toThrow();
    expect(() => assertJwtSecret('a-long-random-secret-value-for-testing')).not.toThrow();
  });

  test('slot responses report occupancy without exposing holder or waitlist IDs', () => {
    const slot = {
      id: 'slot-id',
      labId: 'lab-id',
      date: '2099-01-15',
      period: 1,
      bookedBy: { toString: () => 'student-id' },
      waitlist: [{ toString: () => 'waiting-student-id' }],
    };

    expect(slotView(slot)).toEqual({
      id: 'slot-id',
      labId: 'lab-id',
      date: '2099-01-15',
      period: 1,
      isBooked: true,
      isBookedByMe: undefined,
      waitlistCount: 1,
      isWaitlisted: undefined,
    });
    expect(JSON.stringify(slotView(slot))).not.toContain('student-id');
  });

  test('throttles repeated registration attempts by IP', async () => {
    const app = createApp();
    const attempts = await Promise.all(
      Array.from({ length: 11 }, () => request(app).post('/api/v1/auth/register').send({})),
    );

    expect(attempts.filter((result) => result.status === 429)).toHaveLength(1);
    expect(attempts.every((result) => result.status === 422 || result.status === 429)).toBe(true);
  });
});
