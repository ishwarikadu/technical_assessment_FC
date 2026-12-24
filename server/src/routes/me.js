const express = require('express');
const Slot = require('../models/Slot');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncRoute } = require('../lib/errors');
const { slotView } = require('../lib/slotView');

const router = express.Router();

router.get(
  '/bookings',
  authenticate,
  requireRole('student'),
  asyncRoute(async (req, res) => {
    const slots = await Slot.find({ bookedBy: req.user._id }).sort({ date: 1, period: 1 });
    res.json({ bookings: slots.map((slot) => slotView(slot, req.user._id)) });
  }),
);

module.exports = router;
