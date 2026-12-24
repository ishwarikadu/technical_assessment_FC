const PERIOD_STARTS_IST = [
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
];

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isPastPeriod(date, period, now = new Date()) {
  if (!isValidDate(date) || !Number.isInteger(period) || period < 1 || period > PERIOD_STARTS_IST.length) {
    return true;
  }
  const istStart = Date.parse(`${date}T${PERIOD_STARTS_IST[period - 1]}:00+05:30`);
  return now.getTime() >= istStart;
}

module.exports = { PERIOD_STARTS_IST, isPastPeriod, isValidDate };
