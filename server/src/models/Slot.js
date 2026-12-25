const mongoose = require('mongoose');

const slotSchema = new mongoose.Schema(
  {
    labId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lab', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    period: { type: Number, required: true, min: 1, max: 8, validate: Number.isInteger },
    bookedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    waitlist: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
  },
  { timestamps: true },
);

slotSchema.index({ labId: 1, date: 1, period: 1 }, { unique: true });

module.exports = mongoose.model('Slot', slotSchema);
