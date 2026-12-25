import { useCallback, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { api, socketUrl } from './api.js';

const PERIOD_TIMES = [
  '09:00–10:00',
  '10:00–11:00',
  '11:00–12:00',
  '12:00–13:00',
  '13:00–14:00',
  '14:00–15:00',
  '15:00–16:00',
  '16:00–17:00',
];

const PERIODS = PERIOD_TIMES.map((time, index) => ({ period: index + 1, time }));

function messageForApi(error, fallback) {
  const messages = {
    LOCATION_ALREADY_ASSIGNED: 'That room is already assigned to another lab. Choose a different room.',
    LOCATION_REQUIRED_OR_INVALID: 'Choose an available room from the location list.',
    DUPLICATE_RESOURCE: 'That period already exists. Existing periods were left unchanged.',
    INVALID_SLOT: 'Check the date and selected periods, then try again.',
    LAB_NOT_FOUND: 'That lab is no longer available. Refresh the lab list and try again.',
    RATE_LIMITED: 'Too many requests were sent. Wait a moment and try again.',
  };
  return messages[error?.code] || fallback;
}

function Modal({ title, children, onClose, footer, tone = '' }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose?.();
    }}>
      <section className={`modal-card ${tone}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button className="modal-close" type="button" aria-label="Close dialog" onClick={onClose}>×</button>
        <h2 id="modal-title">{title}</h2>
        <div className="modal-content">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </section>
    </div>
  );
}

function istToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function AuthPanel({ onAuthenticated }) {
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const path = registering ? '/auth/register' : '/auth/login';
      const payload = await api(path, {
        method: 'POST',
        body: JSON.stringify(registering ? { name, email, password } : { email, password }),
      });
      onAuthenticated(payload);
    } catch (requestError) {
      setError(requestError.code || 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark">L</div>
        <p className="eyebrow">CAMPUS FACILITIES</p>
        <h1>{registering ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted">Book a lab period that works for you.</p>
        {registering && (
          <label>
            Full name
            <input autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
        )}
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={registering ? 'new-password' : 'current-password'}
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary full" disabled={busy} type="submit">
          {busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
        </button>
        <p className="auth-switch">
          {registering ? 'Already registered?' : 'New to campus labs?'}{' '}
          <button type="button" className="text-button" onClick={() => { setError(''); setRegistering(!registering); }}>
            {registering ? 'Sign in' : 'Create account'}
          </button>
        </p>
      </form>
    </main>
  );
}

function AdminPanel({ labs, selectedLabId, date, token, onLabsChanged, onSlotsChanged, onDateChange, onShowMessage }) {
  const [locations, setLocations] = useState([]);
  const [showAddLab, setShowAddLab] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [busy, setBusy] = useState(false);
  const [labName, setLabName] = useState('');
  const [labCode, setLabCode] = useState('');
  const [location, setLocation] = useState('');
  const [startDate, setStartDate] = useState(date);
  const [endDate, setEndDate] = useState(date);
  const [scheduleLabId, setScheduleLabId] = useState(selectedLabId);
  const [addPeriods, setAddPeriods] = useState([]);
  const [schedulePeriodsSelected, setSchedulePeriodsSelected] = useState([]);
  const [periodsError, setPeriodsError] = useState('');

  const loadLocations = useCallback(async () => {
    const result = await api('/labs/locations', { token });
    setLocations(result.locations);
  }, [token]);

  useEffect(() => {
    loadLocations().catch((error) => onShowMessage({
      title: 'Could not load rooms',
      message: messageForApi(error, 'Please refresh the page and try again.'),
      tone: 'error',
    }));
  }, [loadLocations, onShowMessage]);

  useEffect(() => {
    setScheduleLabId(selectedLabId);
  }, [selectedLabId]);

  function datesInRange(first, last) {
    const dates = [];
    for (let cursor = new Date(`${first}T00:00:00Z`); cursor <= new Date(`${last}T00:00:00Z`); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      dates.push(cursor.toISOString().slice(0, 10));
    }
    return dates;
  }

  async function createPeriodsForLab(targetLabId, firstDate, lastDate, selectedPeriods) {
    const results = { created: 0, alreadyExisted: 0, failed: [] };
    for (const targetDate of datesInRange(firstDate, lastDate)) {
      for (const period of selectedPeriods) {
        try {
          await api(`/labs/${targetLabId}/slots`, {
            token,
            method: 'POST',
            body: JSON.stringify({ date: targetDate, period }),
          });
          results.created += 1;
        } catch (error) {
          if (error.status === 409) results.alreadyExisted += 1;
          else results.failed.push(`${targetDate}, period ${period}: ${messageForApi(error, 'request failed')}`);
        }
      }
    }
    return results;
  }

  function completionMessage(results) {
    const parts = [`${results.created} period${results.created === 1 ? '' : 's'} added`];
    if (results.alreadyExisted) parts.push(`${results.alreadyExisted} already existed and were skipped`);
    if (results.failed.length) parts.push(`${results.failed.length} could not be added`);
    return `${parts.join('; ')}.${results.failed.length ? ` First issue: ${results.failed[0]}` : ''}`;
  }

  async function createLabAndSchedule(event) {
    event.preventDefault();
    if (startDate > endDate) {
      setPeriodsError('The end date must be on or after the start date.');
      return;
    }
    if (!addPeriods.length) {
      setPeriodsError('Select at least one period.');
      return;
    }
    if (!location) {
      setPeriodsError('Choose an available room.');
      return;
    }
    setBusy(true);
    setPeriodsError('');
    try {
      const { lab } = await api('/labs', {
        token,
        method: 'POST',
        body: JSON.stringify({ name: labName, code: labCode, location }),
      });
      const results = await createPeriodsForLab(lab.id || lab._id, startDate, endDate, addPeriods);
      await Promise.all([onLabsChanged(), loadLocations(), onSlotsChanged()]);
      setShowAddLab(false);
      setLabName('');
      setLabCode('');
      setLocation('');
      onShowMessage({
        title: results.failed.length ? 'Lab created with some issues' : 'Lab and schedule created',
        message: `“${lab.name}” is at ${lab.location}. ${completionMessage(results)}`,
        tone: results.failed.length ? 'warning' : 'success',
      });
    } catch (error) {
      if (error.status === 409) await loadLocations();
            setPeriodsError(error.code === 'DUPLICATE_RESOURCE' ? 'That lab code is already used.' : messageForApi(error, 'The lab could not be created. Check the details and try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function scheduleExistingLab(event) {
    event.preventDefault();
    if (!scheduleLabId) {
      setPeriodsError('Choose a lab.');
      return;
    }
    if (startDate > endDate) {
      setPeriodsError('The end date must be on or after the start date.');
      return;
    }
    if (!schedulePeriodsSelected.length) {
      setPeriodsError('Select at least one period.');
      return;
    }
    setBusy(true);
    setPeriodsError('');
    const results = await createPeriodsForLab(scheduleLabId, startDate, endDate, schedulePeriodsSelected);
    setBusy(false);
    await onSlotsChanged();
    setShowSchedule(false);
    onShowMessage({
      title: results.failed.length ? 'Schedule updated with some issues' : 'Schedule updated',
      message: completionMessage(results),
      tone: results.failed.length ? 'warning' : 'success',
    });
  }

  function togglePeriod(current, setter, period) {
    setter(current.includes(period) ? current.filter((value) => value !== period) : [...current, period].sort((a, b) => a - b));
  }

  function periodChoices(selected, setter) {
    return (
      <fieldset className="period-picker">
        <legend>Periods</legend>
        <div className="period-check-grid">
          {PERIODS.map(({ period, time }) => (
            <label className="period-check" key={period}>
              <input
                type="checkbox"
                checked={selected.includes(period)}
                onChange={() => togglePeriod(selected, setter, period)}
              />
              <span><strong>Period {period}</strong><small>{time}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  return (
    <section className="admin-panel">
      <div className="section-heading">
        <div><p className="eyebrow">ADMIN TOOLS</p><h2>Manage campus labs</h2></div>
        <div className="admin-actions">
          <button className="button quiet" type="button" onClick={() => {
            setStartDate(date);
            setEndDate(date);
            setAddPeriods([]);
            setPeriodsError('');
            setShowSchedule(true);
          }}>Schedule periods</button>
          <button className="button primary" type="button" onClick={() => {
            setStartDate(date);
            setEndDate(date);
            setAddPeriods([]);
            setPeriodsError('');
            setShowAddLab(true);
          }}>+ Add lab</button>
        </div>
      </div>
      <div className="admin-lab-list">
        {labs.length ? labs.map((lab) => (
          <div className="admin-lab-row" key={lab.id}>
            <span className="lab-initial">{lab.name.slice(0, 1).toUpperCase()}</span>
            <span><strong>{lab.name}</strong><small>{lab.code} · {lab.location}</small></span>
            <button type="button" className="text-button" onClick={() => {
              setScheduleLabId(lab.id);
              setStartDate(date);
              setEndDate(date);
              setSchedulePeriodsSelected([]);
              setPeriodsError('');
              setShowSchedule(true);
            }}>Schedule</button>
          </div>
        )) : <p className="muted small">No active labs yet. Add one to get started.</p>}
      </div>

      {showAddLab && (
        <Modal title="Add a lab" onClose={() => !busy && setShowAddLab(false)} tone="wide-modal">
          <p className="modal-intro">Create the lab and reserve its periods in one step.</p>
          <form className="modal-form" onSubmit={createLabAndSchedule}>
            <div className="form-two-col">
              <label>Lab name<input autoFocus required maxLength={120} value={labName} onChange={(event) => setLabName(event.target.value)} /></label>
              <label>Lab code<input required value={labCode} onChange={(event) => setLabCode(event.target.value)} /></label>
            </div>
            <label>Room location
              <select required value={location} onChange={(event) => setLocation(event.target.value)}>
                <option value="">Select an available room</option>
                {locations.map(({ location: room, taken }) => (
                  <option value={room} disabled={taken} key={room}>{room}{taken ? ' · Already assigned' : ''}</option>
                ))}
              </select>
            </label>
            <div className="form-two-col">
              <label>First date<input type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
              <label>Last date<input type="date" required min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
            </div>
            {periodChoices(addPeriods, setAddPeriods)}
            {periodsError && <p className="form-error" role="alert">{periodsError}</p>}
            <div className="modal-footer">
              <button type="button" className="button quiet" disabled={busy} onClick={() => setShowAddLab(false)}>Back</button>
              <button className="button primary" disabled={busy}>{busy ? 'Creating lab and periods…' : 'Create lab and periods'}</button>
            </div>
          </form>
        </Modal>
      )}

      {showSchedule && (
        <Modal title="Schedule periods" onClose={() => !busy && setShowSchedule(false)} tone="wide-modal">
          <p className="modal-intro">Add periods to an existing lab. Periods already on the schedule will be skipped.</p>
          <form className="modal-form" onSubmit={scheduleExistingLab}>
            <label>Lab
              <select required value={scheduleLabId} onChange={(event) => setScheduleLabId(event.target.value)}>
                <option value="">Choose a lab</option>
                {labs.map((lab) => <option value={lab.id} key={lab.id}>{lab.name} · {lab.location}</option>)}
              </select>
            </label>
            <div className="form-two-col">
              <label>First date<input type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
              <label>Last date<input type="date" required min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
            </div>
            {periodChoices(schedulePeriodsSelected, setSchedulePeriodsSelected)}
            {periodsError && <p className="form-error" role="alert">{periodsError}</p>}
            <div className="modal-footer">
              <button type="button" className="button quiet" disabled={busy} onClick={() => setShowSchedule(false)}>Back</button>
              <button className="button primary" disabled={busy}>{busy ? 'Scheduling periods…' : 'Add periods'}</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('campus-token'));
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(token));
  const [labs, setLabs] = useState([]);
  const [labId, setLabId] = useState('');
  const [date, setDate] = useState(istToday);
  const [slots, setSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [pageError, setPageError] = useState('');
  const [notice, setNotice] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);
  const [busySlot, setBusySlot] = useState('');
  const [dialog, setDialog] = useState(null);
  const [pendingCancel, setPendingCancel] = useState(null);
  const [clock, setClock] = useState(Date.now());
  const isAdmin = user?.role === 'admin';

  const showMessage = useCallback((nextDialog) => setDialog(nextDialog), []);

  const loadLabs = useCallback(async () => {
    const result = await api('/labs', { token });
    const list = result.labs.map((lab) => ({ ...lab, id: lab.id || lab._id }));
    setLabs(list);
    setLabId((current) => current && list.some((lab) => lab.id === current) ? current : list[0]?.id || '');
  }, [token]);

  const refreshSlots = useCallback(async () => {
    if (!labId || !date) {
      setSlots([]);
      return;
    }
    setLoadingSlots(true);
    try {
      const result = await api(`/labs/${labId}/slots?date=${encodeURIComponent(date)}`, { token });
      setSlots(result.slots);
      setPageError('');
    } catch (error) {
      setPageError(error.code || 'Could not load availability.');
    } finally {
      setLoadingSlots(false);
    }
  }, [date, labId, token]);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setAuthLoading(false);
      return;
    }
    let active = true;
    api('/auth/me', { token })
      .then(({ user: currentUser }) => { if (active) setUser(currentUser); })
      .catch(() => {
        if (active) {
          localStorage.removeItem('campus-token');
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (user) loadLabs().catch((error) => setPageError(error.code || 'Could not load labs.'));
  }, [loadLabs, user]);

  useEffect(() => {
    refreshSlots();
  }, [refreshSlots]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!token || !labId) {
      setSocketConnected(false);
      return undefined;
    }
    const socket = io(socketUrl(), { auth: { token }, reconnection: true });
    const onConnect = () => {
      setSocketConnected(true);
      socket.emit('lab:subscribe', labId);
      refreshSlots();
    };
    const onDisconnect = () => setSocketConnected(false);
    const onSlotChanged = () => refreshSlots();
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('slot:changed', onSlotChanged);
    return () => {
      socket.emit('lab:unsubscribe', labId);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('slot:changed', onSlotChanged);
      socket.disconnect();
    };
  }, [labId, refreshSlots, token]);

  const slotsByPeriod = useMemo(() => new Map(slots.map((slot) => [slot.period, slot])), [slots]);

  function onAuthenticated(payload) {
    localStorage.setItem('campus-token', payload.token);
    setToken(payload.token);
    setUser(payload.user);
  }

  function signOut() {
    localStorage.removeItem('campus-token');
    setToken(null);
    setUser(null);
    setLabs([]);
    setSlots([]);
  }

  async function performSlotAction(slot, action) {
    setBusySlot(slot.id);
    setPageError('');
    setNotice('');
    try {
      if (action === 'book') {
        await api(`/slots/${slot.id}/book`, { token, method: 'POST', body: JSON.stringify({}) });
      } else if (action === 'cancel') {
        await api(`/slots/${slot.id}/book`, { token, method: 'DELETE' });
      } else if (action === 'join') {
        await api(`/slots/${slot.id}/waitlist`, { token, method: 'POST', body: JSON.stringify({}) });
      } else {
        await api(`/slots/${slot.id}/waitlist/me`, { token, method: 'DELETE' });
      }
      await refreshSlots();
      setNotice('Availability updated.');
      setDialog({
        title: action === 'cancel' ? 'Booking cancelled' :
          action === 'book' ? 'Period booked' :
            action === 'join' ? 'You joined the waitlist' : 'You left the waitlist',
        message: 'The current availability has been refreshed.',
        tone: 'success',
      });
    } catch (error) {
      if (error.status === 409) {
        await refreshSlots();
        setNotice('This period changed. Availability has been refreshed.');
        setDialog({
          title: 'This period just changed',
          message: 'We refreshed the schedule. Please review the latest availability before trying again.',
          tone: 'warning',
        });
      } else {
        setDialog({
          title: 'Could not update this period',
          message: messageForApi(error, 'Please try again. If the problem continues, contact a lab assistant.'),
          tone: 'error',
        });
      }
    } finally {
      setBusySlot('');
    }
  }

  if (authLoading) return <main className="loading-screen">Preparing your campus workspace…</main>;
  if (!user) return <AuthPanel onAuthenticated={onAuthenticated} />;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="#"><span className="brand-mark small-mark">L</span> Labbook</a>
        <div className="topbar-right">
          <span className="user-chip"><span className="avatar">{user.name?.slice(0, 1).toUpperCase()}</span><span>{user.name}<small>{isAdmin ? 'Administrator' : 'Student'}</small></span></span>
          <button className="button quiet" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">CAMPUS LABS · IST</p>
          <h1>Make room for<br /><span>what’s next.</span></h1>
          <p className="hero-copy">Choose a lab and period. Your availability is kept up to date as the campus books.</p>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-core">LAB<br />SPACE</div><span className="art-dot dot-one" /><span className="art-dot dot-two" /></div>
      </section>

      <section className="availability-panel">
        <div className="section-heading">
          <div><p className="eyebrow">FIND A PERIOD</p><h2>Lab availability</h2></div>
          <span className={`connection ${socketConnected ? 'online' : ''}`}><i />{socketConnected ? 'Live updates on' : 'Connecting…'}</span>
        </div>
        <div className="filters">
          <label>LAB
            <select value={labId} onChange={(event) => setLabId(event.target.value)}>
              {labs.length === 0 && <option value="">No labs available</option>}
              {labs.map((lab) => <option key={lab.id} value={lab.id}>{lab.name} · {lab.code} · {lab.location || 'No location'}</option>)}
            </select>
          </label>
          <label>DATE
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <button className="button quiet refresh-button" onClick={refreshSlots} disabled={loadingSlots}>↻ Refresh</button>
        </div>
        {pageError && <p className="form-error page-error" role="alert">{pageError}</p>}
        {notice && <p className="inline-message" role="status">{notice}</p>}
        <div className="slot-grid" aria-live="polite">
          {PERIOD_TIMES.map((time, index) => {
            const period = index + 1;
            const isPast = clock >= Date.parse(`${date}T${time.slice(0, 5)}:00+05:30`);
            const slot = slotsByPeriod.get(period);
            const heldByMe = slot?.isBookedByMe;
            const waitlisted = slot?.isWaitlisted;
            const full = slot?.isBooked;
            const disabled = !slot || busySlot === slot.id;
            return (
              <article className={`slot-card ${heldByMe ? 'mine' : ''} ${!slot ? 'unlisted' : ''}`} key={period}>
                <div className="slot-period"><span>PERIOD {String(period).padStart(2, '0')}</span><strong>{time}</strong></div>
                <div className="slot-state">
                  {!slot ? <><span className="status-dot neutral" />Not scheduled</> :
                  isPast ? <><span className="status-dot neutral" />Closed</> :
                    heldByMe ? <><span className="status-dot mine-dot" />Your booking</> :
                      full ? <><span className="status-dot busy-dot" />Booked <span className="wait-count">{slot.waitlistCount} waiting</span></> :
                        <><span className="status-dot free-dot" />Available</>}
                </div>
                <div className="slot-action">
                  {!slot || isAdmin || isPast ? <span className="muted small">—</span> :
                    heldByMe ? <button className="button danger-outline" disabled={disabled} onClick={() => setPendingCancel(slot)}>{busySlot === slot.id ? 'Working…' : 'Cancel booking'}</button> :
                      waitlisted ? <button className="button quiet" disabled={disabled} onClick={() => performSlotAction(slot, 'leave')}>Leave waitlist</button> :
                        full ? <button className="button secondary" disabled={disabled} onClick={() => performSlotAction(slot, 'join')}>Join waitlist</button> :
                          <button className="button primary" disabled={disabled} onClick={() => performSlotAction(slot, 'book')}>Book period</button>}
                </div>
              </article>
            );
          })}
          {loadingSlots && <div className="grid-loading">Updating periods…</div>}
        </div>
        <div className="legend"><span><i className="free-dot" />Available</span><span><i className="mine-dot" />Your booking</span><span><i className="busy-dot" />Booked</span></div>
      </section>

      {isAdmin && (
        <AdminPanel
          labs={labs}
          selectedLabId={labId}
          date={date}
          token={token}
          onLabsChanged={loadLabs}
          onSlotsChanged={refreshSlots}
          onShowMessage={showMessage}
        />
      )}
      <footer><span>LABBOOK</span><span>Campus spaces, thoughtfully shared.</span><span>Times shown in IST</span></footer>
      {pendingCancel && (
        <Modal
          title="Cancel this booking?"
          onClose={() => setPendingCancel(null)}
          tone="warning"
          footer={(
            <>
              <button type="button" className="button quiet" onClick={() => setPendingCancel(null)}>Keep booking</button>
              <button
                type="button"
                className="button danger-outline"
                disabled={busySlot === pendingCancel.id}
                onClick={() => {
                  const slot = pendingCancel;
                  setPendingCancel(null);
                  performSlotAction(slot, 'cancel');
                }}
              >
                {busySlot === pendingCancel.id ? 'Cancelling…' : 'Yes, cancel booking'}
              </button>
            </>
          )}
        >
          <p>Cancel your reservation for Period {pendingCancel.period} on {pendingCancel.date}? If students are waiting, the first person in line will get the place.</p>
        </Modal>
      )}
      {dialog && (
        <Modal title={dialog.title} onClose={() => setDialog(null)} tone={dialog.tone}>
          <p>{dialog.message}</p>
          <div className="modal-footer">
            <button type="button" className="button primary" onClick={() => setDialog(null)}>Got it</button>
          </div>
        </Modal>
      )}
    </main>
  );
}

export default App;
