const express = require('express');
const Lab = require('../models/Lab');
const Slot = require('../models/Slot');
const { authenticate, optionalAuthenticate, requireRole } = require('../middleware/auth');
const { asyncRoute } = require('../lib/errors');
const { isValidDate } = require('../config/periods');
const { OFFICIAL_LOCATIONS, canonicalLocation } = require('../config/locations');
const { slotView } = require('../lib/slotView');

const router = express.Router();

router.get(
  '/locations',
  asyncRoute(async (req, res) => {
    const labs = await Lab.find({}, { location: 1 }).lean();
    const occupied = new Set(labs.map((lab) => lab.location.toLocaleLowerCase('en-US')));
    res.json({
      locations: OFFICIAL_LOCATIONS.map((location) => ({
        location,
        taken: occupied.has(location.toLocaleLowerCase('en-US')),
      })),
    });
  }),
);

router.get(
  '/',
  asyncRoute(async (req, res) => {
    const labs = await Lab.find({ active: true }).sort({ name: 1 });
    res.json({ labs });
  }),
);

router.post(
  '/',
  authenticate,
  requireRole('admin'),
  asyncRoute(async (req, res) => {
    const { name, code, location } = req.body;
    const canonical = canonicalLocation(location);
    if (typeof name !== 'string' || !name.trim() || typeof code !== 'string' || !code.trim() || !canonical) {
      if (!canonical) return res.status(422).json({ error: 'LOCATION_REQUIRED_OR_INVALID' });
      return res.status(422).json({ error: 'INVALID_INPUT' });
    }
    const lab = await Lab.create({ name: name.trim(), code: code.trim(), location: canonical });
    res.status(201).json({ lab });
  }),
);

router.patch(
  '/:labId',
  authenticate,
  requireRole('admin'),
  asyncRoute(async (req, res) => {
    const update = {};
    if (Object.hasOwn(req.body, 'name')) update.name = req.body.name;
    if (Object.hasOwn(req.body, 'active')) update.active = req.body.active;
    if (Object.hasOwn(req.body, 'location')) {
      const canonical = canonicalLocation(req.body.location);
      if (!canonical) return res.status(422).json({ error: 'LOCATION_REQUIRED_OR_INVALID' });
      update.location = canonical;
    }
    const lab = await Lab.findByIdAndUpdate(
      req.params.labId,
      { $set: update },
      { new: true, runValidators: true },
    );
    if (!lab) return res.status(404).json({ error: 'LAB_NOT_FOUND' });
    res.json({ lab });
  }),
);

router.post(
  '/:labId/slots',
  authenticate,
  requireRole('admin'),
  asyncRoute(async (req, res) => {
    const { date, period } = req.body;
    if (!isValidDate(date) || !Number.isInteger(period) || period < 1 || period > 8) {
      return res.status(422).json({ error: 'INVALID_SLOT' });
    }
    const lab = await Lab.findOne({ _id: req.params.labId, active: true });
    if (!lab) return res.status(404).json({ error: 'LAB_NOT_FOUND' });
    const slot = await Slot.create({ labId: lab.id, date, period });
    res.status(201).json({ slot: slotView(slot) });
  }),
);

router.get(
  '/:labId/slots',
  optionalAuthenticate,
  asyncRoute(async (req, res) => {
    if (!isValidDate(req.query.date)) return res.status(422).json({ error: 'INVALID_DATE' });
    const slots = await Slot.find({ labId: req.params.labId, date: req.query.date }).sort({ period: 1 });
    res.json({ slots: slots.map((slot) => slotView(slot, req.user && req.user._id)) });
  }),
);

module.exports = router;
