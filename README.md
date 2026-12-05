# FrankMed

A small web app that helps an older person (Frank) take his medicines on time.

Three kinds of people use it:

- Frank, the patient, sees today's medicines, gets a reminder on his phone and taps "I took it".
- His family (Marco, his son) gets a message when a dose is missed and can look at a weekly report.
- The doctor adds patients and writes or changes prescriptions.

It's a React front end (Vite, Tailwind) talking to a Fastify API with a SQLite database through Drizzle.
Shared types and validation live in `packages/shared`.

## Running it

You need Node 20 or newer.

```bash
npm install            # also builds packages/shared
npm run db:migrate     # creates apps/api/data/frank_med.db
npm run db:seed        # demo patient, family member and doctor
npm run dev            # API on :3000, web app on :5173
```

Then open http://localhost:5173. Port 3000 is only the API, so opening it in a browser just gives you "Cannot GET /".

If `apps/api/.env` doesn't exist yet, copy `.env.example` there. The defaults work for local use.

### Demo accounts

All three use the password `password123`. The login page shows buttons for them while you're running `npm run dev`. A production build hides them.

| Who | Email |
|-----|-------|
| Frank (patient) | frank@example.com |
| Marco (family) | marco@example.com |
| Dr. Bianchi | doctor@example.com |

### Starting over

Delete `apps/api/data/frank_med.db`, then run `npm run db:migrate` and `npm run db:seed` again.

## How it fits together

```
apps/api      Fastify server, routes in src/routes, background jobs in src/jobs
apps/web      React app, one folder of pages per role (patient, caregiver, doctor)
packages/shared   zod schemas and types used by both
```

A prescription has one or more times of day (dose schedules). From those, a background job creates a dose event for each dose on each day. Everything else hangs off dose events:

1. `generate-dose-events` runs every hour and creates today's and tomorrow's doses in the patient's own time zone. It never creates the same dose twice. It also runs once at startup and right after a doctor saves a prescription.
2. `send-reminders` runs every minute and queues a push notification when a dose is due. It sends a few follow-ups if Frank doesn't answer.
3. `detect-missed-doses` runs every 5 minutes. If a dose is still unanswered after its grace period (45 minutes by default), it's marked missed and the family gets an alert, if Frank has agreed to share that.
4. `process-notifications` sends whatever is queued.

Frank can mark a dose as taken from 2 hours before it's due. If the app marked a dose as missed but he actually took it, he can correct it for up to a day afterwards.

Patients decide what their family can see (medicines, history, health readings, alerts) under Me → "Who can see my medicines". Doctors can't change those settings for them.

## How it looks

Most people using FrankMed are in their seventies or eighties, so the screens are designed for them first and everyone else second.

<p>
  <img src="docs/screenshots/today.png" width="240" alt="Frank's Today screen: the date, his pill box for 8:00 and 20:00, and the first medicine card">
  <img src="docs/screenshots/week.png" width="240" alt="My week: each day drawn as a pill-box compartment, with a short summary above">
  <img src="docs/screenshots/family.png" width="240" alt="Marco's home screen: the same pill box for Frank, showing what was taken and what was missed">
</p>

The Today screen opens with the date, because that's what Frank most often needs to check. His greeting sits underneath it.

Each time of day is drawn like a compartment in a weekly pill box, with one dot per medicine. A dot fills in when that dose is taken and turns into a red ring when it's missed. Marco sees the same pill box on his home screen, and the calendar in "My week" draws whole days the same way.

Only one colour means "do this": the dark green of the cross outside Italian pharmacies. It marks the dose to take now and the doses already taken. Red is kept for things that went wrong, like a missed dose. Everything else is grey.

The text is set in Atkinson Hyperlegible Next, a typeface the Braille Institute designed so that similar characters can't be mistaken for one another. That's why the zero has a slash and the one has a foot. The font ships with the app, so it works offline and nothing is fetched from Google.

"Bigger text and buttons" is on for every new user, buttons are never shorter than 48 px, and the text colours were picked to keep at least 4.5:1 contrast with their background.

## Before using it with real people

This started as a learning project. A few things matter before it goes anywhere near a real patient:

- Set a real `JWT_SECRET` (`openssl rand -base64 32`). The server refuses to start from a build (`npm start`) with a missing, short or example secret. In `npm run dev` it only prints a warning.
- Push reminders need VAPID keys. Generate them with `npx web-push generate-vapid-keys` and put them in `apps/api/.env`. Without them nothing gets delivered, and the queue marks those notifications as failed instead of pretending they were sent.
- Email isn't wired up yet. `process-notifications.ts` only logs emails. Hooking up Resend or similar is the next obvious job.
- Any doctor account can see every patient. There's no doctor-to-patient link yet.
- The drug interaction list in `routes/interactions.ts` is a handful of hard-coded examples. It's not a medical database.
- Login is rate limited in memory, which is fine for one server but not for several.
- Several dependencies are a major version behind and have published security advisories (`npm audit` lists them): Fastify 4 → 5, `@fastify/jwt` 8 → 10, Drizzle 0.29 → 0.45, jsPDF 2 → 4, node-cron 3 → 4. Each upgrade changes APIs, so do them one at a time with the app running.

## Common problems

**"Cannot find module @frank-med/shared"**: the shared package hasn't been built. Run `npm run build:shared`. (`npm install` and `npm run dev` both do this for you.)

**Port 3000 or 5173 already in use**: something from an earlier run is still going. On Windows, `netstat -ano | findstr :3000` shows the process ID and `taskkill /F /PID <id>` stops it. On macOS or Linux, use `lsof -i :3000` and `kill <id>`.

**All this morning's doses show as missed after starting the server**: that's expected if the server wasn't running when they were due. Nobody was reminded, so no alert goes to the family. Frank can still mark them as taken.

## Checks on GitHub

`.github/workflows/ci.yml` runs on every push: a clean `npm ci`, `npm run typecheck`, a web build, and a migrate + seed on an empty database. If the check next to a commit turns red, its log shows which step broke. Run `npm run typecheck` locally before pushing to catch the same problems sooner.

## Changing things

- Database schema: edit `apps/api/src/db/schema.ts`, run `npm run db:generate` to create a migration, then `npm run db:migrate`.
- Shared validation or types: edit `packages/shared/src`, then `npm run build:shared` (the dev servers don't watch it).
- `npm run db:studio` opens a browser view of the database, handy for checking what a job actually did.

There are no automated tests yet. That's probably the most useful thing to add next, starting with the dose generation and missed-dose jobs, since they're where the time zone bugs lived.

## License

MIT
