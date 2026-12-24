function slotView(slot, viewerId) {
  const bookedBy = slot.bookedBy && slot.bookedBy._id ? slot.bookedBy._id : slot.bookedBy;
  return {
    id: slot.id,
    labId: String(slot.labId),
    date: slot.date,
    period: slot.period,
    isBooked: Boolean(bookedBy),
    isBookedByMe: viewerId && bookedBy ? bookedBy.toString() === viewerId.toString() : undefined,
    waitlistCount: slot.waitlist.length,
    isWaitlisted: viewerId ? slot.waitlist.some((userId) => userId.equals(viewerId)) : undefined,
  };
}

module.exports = { slotView };
