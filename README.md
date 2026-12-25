# technical_assessment_FC
# Campus Lab Booking

A MERN app for booking college labs in fixed periods. Students book a period or join its waitlist. Lab assistants (admins) create labs and schedule periods.

The main problem it solves: two students clicking **Book** at the same moment must never both get the slot.

## Features

- Student registration and login, with separate student and admin roles
- Race-safe booking: one winner per period, everyone else gets a conflict
- First-come, first-served waitlist with automatic promotion when the holder cancels
- Live availability updates through Socket.IO
- Admins create a lab and its periods for a date range in one step
- One lab per room, chosen from a fixed room list
- Periods that have already started (IST) are closed

## Technologies

React 18, Vite, Node.js, Express, MongoDB with Mongoose 9, Socket.IO, JWT, bcrypt, Jest and Supertest.

## Architecture

```
client/src/          React app (App.jsx, api.js)
server/src/
  routes/            REST endpoints under /api/v1
  models/            User, Lab, Slot
  middleware/        authentication, roles, rate limiting
  config/            period timetable, room list, secret checks
  sockets/           live update events
server/tests/        Jest tests
scripts/             admin creation and a read-only location audit
```

Each `Slot` document stores its holder (`bookedBy`) and an ordered `waitlist` array. MongoDB updates a single document atomically, so:

- **Booking** is one conditional update that matches only when `bookedBy` is `null`.
- **Cancellation** is one update pipeline that gives the slot to the first waiting student and removes them from the queue. The slot is never free in between.
- **Live updates** send only `slot:changed`. Clients then fetch the latest state, and other students' IDs are never sent to the browser.

### API

| Method and path (under `/api/v1`) | Who | Purpose |
|---|---|---|
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | All | Accounts |
| `GET /labs`, `GET /labs/:labId/slots?date=` | All | Labs and availability |
| `POST /labs`, `PATCH /labs/:labId`, `POST /labs/:labId/slots` | Admin | Manage labs and periods |
| `POST` / `DELETE /slots/:slotId/book` | Student | Book or cancel |
| `POST /slots/:slotId/waitlist`, `DELETE /slots/:slotId/waitlist/me` | Student | Join or leave the waitlist |
| `GET /me/bookings` | Student | My bookings |

## Installation and execution

You need Node.js 20.19 or newer and a MongoDB database (local or Atlas).

```bash
git clone https://github.com/ishwarikadu/technical_assessment_FC.git
cd technical_assessment_FC
npm install
npm --prefix client install
cp .env.example .env
```

Fill in `.env`: the database URIs, a `JWT_SECRET` (the file shows how to generate one) and the admin name, email and password (12+ characters).

```bash
npm run create-admin
npm run dev        # API on http://localhost:4000
npm run client     # second terminal, app on http://localhost:5173
```

To try it: sign in as admin and add a lab with periods on a **future** date. Then register two students in different browsers.

## Demonstration

| Admin creates a lab | Student A books |
|---|---|
| ![Add lab](docs/screenshots/add-lab.png) | ![Book](docs/screenshots/book.png) |

| Student B joins the waitlist | A cancels, B gets the slot |
|---|---|
| ![Waitlist](docs/screenshots/waitlist.png) | ![Promotion](docs/screenshots/promotion.png) |

## Testing

Tests run against a real MongoDB database whose name must end in `_test`. Set `TEST_MONGODB_URI` in `.env`, then:

```bash
npm test
npm run build
```

The 8 tests cover:

- 20 simultaneous bookings for one slot, with exactly one success
- cancellation promoting the first waiting student
- room rules and bulk period creation
- JWT secret checks, registration rate limiting and hiding of student IDs

## Known limitations

- A room can belong to only one lab. Letting several subject labs share it would need a unique index on room, date and period.
- A student can hold the same period in two different labs.
- The waitlist has no size limit.
- Admins can create periods in the past (they show as Closed).
- Newly created periods appear for other users only after a refresh.
- Malformed JSON returns a 500 instead of a 400.
- The login token is kept in `localStorage`.

## Code0 usage

**1. Planning.** Code0's first plan used multi-document transactions and an event outbox. I simplified it to single-document atomic updates.
*Verified:* the 20-request concurrency test.
*Outcome:* a smaller design with no replica-set requirement.

**2. Backend generation and review.** Code0 built the models, authentication, booking and waitlist. Review showed the cancel route used an update pipeline without `updatePipeline: true`, which Mongoose 9 requires, and no test covered it.
*Verified:* added an integration test for cancel and promotion.
*Outcome:* fixed the route.

**3. Frontend.** Code0 built the React app. Manual testing showed that no periods loaded: the API sent `_id` while the UI read `id`.
*Verified:* traced it using the browser console.
*Outcome:* fixed the mapping by hand.

**4. Admin redesign.** Using the app as a lab assistant showed that creating a lab and its periods separately was awkward. Code0 audited existing data first, then built the combined popup and room rules.
*Verified:* I approved the data changes explicitly and ran the tests and build.
*Outcome:* one-step lab setup.
