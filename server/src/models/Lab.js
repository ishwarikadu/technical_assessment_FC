const mongoose = require('mongoose');

const labSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, trim: true, uppercase: true },
    location: { type: String, trim: true, maxlength: 200, default: '' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

labSchema.index({ code: 1 }, { unique: true });
labSchema.index({ active: 1, name: 1 });

module.exports = mongoose.model('Lab', labSchema);
