require('dotenv').config();
const mongoose = require('mongoose');

mongoose.set('autoIndex', false);
const Lab = require('../server/src/models/Lab');

const APPROVED_MAPPINGS = [
  { id: '6b2dc4e45d364b2381d2ad65', code: '0905', expectedLocation: 'Block A - Room 101' },
  { id: '6b2dc64f5d364b2381d2ad66', code: '0911', expectedLocation: 'Block A - Room 102' },
];

function normalizeLocation(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US') : '';
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured');

  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
  const collection = mongoose.connection.collection(Lab.collection.collectionName);
  const allLabs = await collection.find({}, { projection: { _id: 1, code: 1, location: 1 } }).toArray();
  const expectedById = new Map(APPROVED_MAPPINGS.map((mapping) => [mapping.id, mapping]));

  for (const mapping of APPROVED_MAPPINGS) {
    const lab = allLabs.find((item) => String(item._id) === mapping.id);
    if (!lab || lab.code !== mapping.code) {
      throw new Error(`Approved lab ${mapping.id} with code ${mapping.code} was not found; no changes made`);
    }
    if (lab.location !== 'lab' && lab.location !== mapping.expectedLocation) {
      throw new Error(`Lab ${mapping.id} no longer has the audited location; no changes made`);
    }
  }

  const futureLocations = allLabs.map((lab) => {
    const mapping = expectedById.get(String(lab._id));
    return { id: String(lab._id), location: mapping ? mapping.expectedLocation : lab.location };
  });
  const grouped = new Map();
  for (const item of futureLocations) {
    const key = normalizeLocation(item.location);
    if (!key) throw new Error(`Lab ${item.id} has a blank location; no changes made`);
    const ids = grouped.get(key) || [];
    ids.push(item.id);
    grouped.set(key, ids);
  }
  const collisions = [...grouped.entries()].filter(([, ids]) => ids.length > 1);
  if (collisions.length) {
    throw new Error(`Location uniqueness check failed before writes: ${JSON.stringify(collisions)}`);
  }

  for (const mapping of APPROVED_MAPPINGS) {
    if (allLabs.find((lab) => String(lab._id) === mapping.id).location === mapping.expectedLocation) continue;
    const result = await collection.updateOne(
      { _id: new mongoose.Types.ObjectId(mapping.id), code: mapping.code, location: 'lab' },
      { $set: { location: mapping.expectedLocation } },
    );
    if (result.modifiedCount !== 1) {
      throw new Error(`Could not apply the approved mapping for lab ${mapping.id}`);
    }
  }

  await collection.createIndex(
    { location: 1 },
    { unique: true, collation: { locale: 'en', strength: 2 }, name: 'location_unique_ci' },
  );
  process.stdout.write('Applied only the two approved lab location mappings and created location_unique_ci.\n');
}

main()
  .catch((error) => {
    process.stderr.write(`Approved location migration failed: ${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });
