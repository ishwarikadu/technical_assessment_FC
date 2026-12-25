const mongoose = require('mongoose');
const { canonicalLocation } = require('../config/locations');

const labSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, trim: true, uppercase: true },
    location: {
      type: String,
      required: [true, 'Choose a location for this lab'],
      trim: true,
      maxlength: 200,
      set: (value) => canonicalLocation(value) || (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value),
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

labSchema.index({ code: 1 }, { unique: true });
labSchema.index(
  { location: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 }, name: 'location_unique_ci' },
);
labSchema.index({ active: 1, name: 1 });

module.exports = mongoose.model('Lab', labSchema);
