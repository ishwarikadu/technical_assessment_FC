const OFFICIAL_LOCATIONS = [
  'Block A - Room 101',
  'Block A - Room 102',
  'Block B - Room 201',
  'Block B - Room 202',
  'Block C - Room 301',
  'Block C - Room 302',
];

function normalizeLocation(value) {
  return typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US')
    : '';
}

function canonicalLocation(value) {
  const key = normalizeLocation(value);
  return OFFICIAL_LOCATIONS.find((location) => normalizeLocation(location) === key) || null;
}

module.exports = { OFFICIAL_LOCATIONS, canonicalLocation, normalizeLocation };
