const express = require('express');
const mongoose = require('mongoose');
const Slot = require('../models/Slot');
const { authenticate, optionalAuthenticate, requireRole } = require('../middleware/auth');
const { asyncRoute } = require('../lib/errors');
const { isPastPeriod } = require('../config/periods');
const { notifySlotChanged } = require('../sockets');
const { slotView } = require('../lib/slotView');

const router = express.Router();

router.get(
  '/:slotId',
  optionalAuthenticate,
  asyncRoute(async (req, res) => {
    const slot = await Slot.findById(req.params.slotId);
    if (!slot) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
    res.json({ slot: slotView(slot, req.user && req.user._id) });
  }),
);

router.post(
  '/:slotId/book',
  authenticate,
  requireRole('student'),
  asyncRoute(async (req, res) => {
    const current = await Slot.findById(req.params.slotId).select('date period');
    if (!current) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
    if (isPastPeriod(current.date, current.period)) return res.status(409).json({ error: 'PERIOD_PAST' });

    const slot = await Slot.findOneAndUpdate(
      { _id: current._id, bookedBy: null },
      { $set: { bookedBy: req.user._id } },
      { new: true },
    );
    if (!slot) return res.status(409).json({ error: 'SLOT_UNAVAILABLE' });
    notifySlotChanged(req.app.get('io'), slot.id, slot.labId);
    res.status(201).json({ slot: slotView(slot, req.user._id) });
  }),
);

router.post(
  '/:slotId/waitlist',
  authenticate,
  requireRole('student'),
  asyncRoute(async (req, res) => {
    const current = await Slot.findById(req.params.slotId).select('date period');
    if (!current) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
    if (isPastPeriod(current.date, current.period)) return res.status(409).json({ error: 'PERIOD_PAST' });

    const slot = await Slot.findOneAndUpdate(
      {
        _id: current._id,
        $and: [{ bookedBy: { $ne: null } }, { bookedBy: { $ne: req.user._id } }],
        waitlist: { $ne: req.user._id },
      },
      { $push: { waitlist: req.user._id } },
      { new: true },
    );
    if (!slot) return res.status(409).json({ error: 'WAITLIST_UNAVAILABLE_OR_ALREADY_JOINED' });
    notifySlotChanged(req.app.get('io'), slot.id, slot.labId);
    res.status(200).json({ slot: slotView(slot, req.user._id) });
  }),
);

router.delete(
  '/:slotId/waitlist/me',
  authenticate,
  requireRole('student'),
  asyncRoute(async (req, res) => {
    const current = await Slot.findById(req.params.slotId).select('date period');
    if (!current) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
    if (isPastPeriod(current.date, current.period)) return res.status(409).json({ error: 'PERIOD_PAST' });

    const slot = await Slot.findOneAndUpdate(
      { _id: current._id, waitlist: req.user._id },
      { $pull: { waitlist: req.user._id } },
      { new: true },
    );
    if (!slot) return res.status(409).json({ error: 'NOT_WAITLISTED' });
    notifySlotChanged(req.app.get('io'), slot.id, slot.labId);
    res.json({ slot: slotView(slot, req.user._id) });
  }),
);

router.delete(
  '/:slotId/book',
  authenticate,
  requireRole('student'),
  asyncRoute(async (req, res) => {
    const current = await Slot.findById(req.params.slotId).select('date period bookedBy waitlist');
    if (!current) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
    if (isPastPeriod(current.date, current.period)) return res.status(409).json({ error: 'PERIOD_PAST' });

    const slot = await Slot.findOneAndUpdate(
      { _id: current._id, bookedBy: req.user._id },
      [
        {
          $set: {
            bookedBy: {
              $cond: [
                { $gt: [{ $size: { $ifNull: ['$waitlist', []] } }, 0] },
                { $arrayElemAt: ['$waitlist', 0] },
                null,
              ],
            },
            waitlist: {
              $cond: [
                { $gt: [{ $size: { $ifNull: ['$waitlist', []] } }, 0] },
                { $slice: ['$waitlist', 1, { $size: '$waitlist' }] },
                '$waitlist',
              ],
            },
          },
        },
      ],
      { new: true, updatePipeline:true },
    );
    if (!slot) return res.status(409).json({ error: 'NOT_BOOKED_BY_USER' });
    notifySlotChanged(req.app.get('io'), slot.id, slot.labId);
    res.json({ slot: slotView(slot, req.user._id), promoted: Boolean(slot.bookedBy) });
  }),
);

router.get(
  '/:slotId/waitlist/me',
  authenticate,
  requireRole('student'),
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.slotId)) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
    const slot = await Slot.findById(req.params.slotId).select('waitlist');
    if (!slot) return res.status(404).json({ error: 'SLOT_NOT_FOUND' });
    const position = slot.waitlist.findIndex((userId) => userId.equals(req.user._id));
    res.json({ position: position < 0 ? null : position + 1 });
  }),
);

module.exports = router;
