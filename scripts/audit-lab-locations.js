require('dotenv').config();
const mongoose = require('mongoose');

mongoose.set('autoIndex', false);
const Lab = require('../server/src/models/Lab');

function normalizeLocation(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US') : '';
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured');

  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
  const labs = await Lab.find({}, { name: 1, code: 1, location: 1 }).lean();
  const blankLocations = [];
  const locationsByKey = new Map();
  const allLocations = [];

  for (const lab of labs) {
    const key = normalizeLocation(lab.location);
    const record = {
      id: String(lab._id),
      name: lab.name || '(unnamed lab)',
      code: lab.code || '(no code)',
      location: typeof lab.location === 'string' ? lab.location : null,
    };
    allLocations.push({ ...record, normalizedLocation: key || null });
    if (!key) {
      blankLocations.push(record);
      continue;
    }
    const records = locationsByKey.get(key) || [];
    records.push(record);
    locationsByKey.set(key, records);
  }

  const duplicateLocations = [...locationsByKey.entries()]
    .filter(([, records]) => records.length > 1)
    .map(([normalizedLocation, records]) => ({ normalizedLocation, labs: records }));

  process.stdout.write(`Labs inspected: ${labs.length}\n`);
  process.stdout.write(`Current lab locations:\n${JSON.stringify(allLocations, null, 2)}\n`);
  process.stdout.write(`Blank/missing locations: ${blankLocations.length}\n`);
  if (blankLocations.length) process.stdout.write(`${JSON.stringify(blankLocations, null, 2)}\n`);
  process.stdout.write(`Duplicate normalized locations: ${duplicateLocations.length}\n`);
  if (duplicateLocations.length) process.stdout.write(`${JSON.stringify(duplicateLocations, null, 2)}\n`);
  if (!blankLocations.length && !duplicateLocations.length) {
    process.stdout.write('No blank or duplicate locations found.\n');
  }
}

main()
  .catch((error) => {
    process.stderr.write(`Lab location audit failed: ${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });
