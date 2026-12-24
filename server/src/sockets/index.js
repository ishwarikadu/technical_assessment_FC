function notifySlotChanged(io, slotId, labId) {
  if (io) io.to(`lab:${labId}`).emit('slot:changed', { slotId: String(slotId) });
}

module.exports = { notifySlotChanged };
