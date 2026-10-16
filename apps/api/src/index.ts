import './env.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { authRoutes } from './routes/auth.js';
import { patientRoutes } from './routes/patients.js';
import { prescriptionRoutes } from './routes/prescriptions.js';
import { doseEventRoutes } from './routes/dose-events.js';
import { reportRoutes } from './routes/reports.js';
import { notificationRoutes } from './routes/notifications.js';
import { caregiverRoutes } from './routes/caregiver.js';
import sideEffectsRoutes from './routes/side-effects.js';
import vitalsRoutes from './routes/vitals.js';
import analyticsRoutes from './routes/analytics.js';
import interactionsRoutes from './routes/interactions.js';
import auditRoutes from './routes/audit.js';
import { consentRoutes } from './routes/consents.js';
import { startJobs } from './jobs/index.js';
import { ZodError } from 'zod';
import { eq } from 'drizzle-orm';
import { db, schema } from './db/index.js';

const DEFAULT_JWT_SECRET = 'super-secret-change-in-production';

// Secrets that have ever been committed or shipped in an example file.
// Anyone can sign a "doctor" token with these, so they are only tolerated
// while developing from the TypeScript sources (npm run dev).
const KNOWN_PLACEHOLDER_SECRETS = new Set([
  DEFAULT_JWT_SECRET,
  'your-super-secret-jwt-key-change-in-production',
  'frank-med-super-secret-jwt-key-change-me',
]);
const runningFromSource = import.meta.url.endsWith('.ts');
const jwtSecret = process.env.JWT_SECRET || DEFAULT_JWT_SECRET;
const weakSecret = KNOWN_PLACEHOLDER_SECRETS.has(jwtSecret) || jwtSecret.length < 32;

if (weakSecret) {
  if (process.env.NODE_ENV === 'production' || !runningFromSource) {
    console.error(
      'JWT_SECRET is missing, too short (< 32 characters) or still an example value.\n' +
      'Generate one with: openssl rand -base64 32   and put it in apps/api/.env'
    );
    process.exit(1);
  }
  console.warn('[Config] Using a weak JWT_SECRET. Fine for local development, never for real patients.');
}

const fastify = Fastify({
  logger: true,
});

// Register plugins
await fastify.register(cors, {
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
});

await fastify.register(jwt, {
  secret: jwtSecret,
});

// Auth decorator.
// The token proves who the person is; what they're allowed to do is read
// from the database on every request, so a disabled account or a removed
// role stops working straight away instead of when the token runs out.
fastify.decorate('authenticate', async function (request: any, reply: any) {
  try {
    await request.jwtVerify();
  } catch {
    return reply.status(401).send({ error: 'Unauthorized', message: 'Your session has expired. Please sign in again.' });
  }

  const [dbUser] = await db.select().from(schema.users).where(eq(schema.users.id, request.user.id));
  if (!dbUser || !dbUser.isActive) {
    return reply.status(401).send({ error: 'Unauthorized', message: 'Please sign in again.' });
  }

  const roleRows = await db
    .select({ name: schema.roles.name })
    .from(schema.userRoles)
    .innerJoin(schema.roles, eq(schema.userRoles.roleId, schema.roles.id))
    .where(eq(schema.userRoles.userId, dbUser.id));

  request.user = {
    id: dbUser.id,
    email: dbUser.email,
    fullName: dbUser.fullName,
    roles: roleRows.map((r) => r.name),
  };
});

// Health check
fastify.get('/health', async () => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

// Global error handler (must be set before routes are registered,
// otherwise the route plugins never inherit it)
fastify.setErrorHandler((error, request, reply) => {
  // Validation errors from zod: tell the client what was wrong instead of a generic 500
  // (checked by shape too: the shared package can carry its own copy of zod)
  if (error instanceof ZodError || (error as any)?.name === 'ZodError' || Array.isArray((error as any)?.issues)) {
    const issues = (error as unknown as ZodError).issues;
    return reply.status(400).send({
      error: 'Validation error',
      message: friendlyValidationMessage(issues[0]),
      issues, // the raw details are still here for developers
    });
  }

  fastify.log.error(error);

  const statusCode = error.statusCode || 500;

  if (statusCode >= 500) {
    reply.status(500).send({
      error: 'Internal Server Error',
      message: 'Something went wrong',
    });
  } else {
    reply.status(statusCode).send({
      error: error.name,
      message: error.message,
    });
  }
});

// People see this text, so turn "schedules.0.daysOfWeek: Expected array,
// received null" into something a doctor or patient can act on.
function friendlyValidationMessage(issue?: { path: (string | number)[]; message: string }): string {
  if (!issue) return "Something in the form isn't right. Please check it and try again.";
  const field = [...issue.path].reverse().find((p) => typeof p === 'string') as string | undefined;
  if (!field) return "Something in the form isn't right. Please check it and try again.";
  const label = field.replace(/([A-Z])/g, ' $1').toLowerCase().trim();
  if (issue.message === 'Required') return `Please fill in the ${label}.`;
  if (/^(Expected|Invalid input|Unrecognized|Invalid enum)/.test(issue.message)) {
    return `Please check the "${label}" field and try again.`;
  }
  return issue.message; // our own messages are already written for people
}

// Register routes
await fastify.register(authRoutes, { prefix: '/api/auth' });
await fastify.register(patientRoutes, { prefix: '/api/patients' });
await fastify.register(prescriptionRoutes, { prefix: '/api/prescriptions' });
await fastify.register(doseEventRoutes, { prefix: '/api/dose-events' });
await fastify.register(reportRoutes, { prefix: '/api/reports' });
await fastify.register(notificationRoutes, { prefix: '/api/notifications' });
await fastify.register(caregiverRoutes, { prefix: '/api/caregiver' });
await fastify.register(sideEffectsRoutes, { prefix: '/api' });
await fastify.register(vitalsRoutes, { prefix: '/api' });
await fastify.register(analyticsRoutes, { prefix: '/api' });
await fastify.register(interactionsRoutes, { prefix: '/api' });
await fastify.register(auditRoutes, { prefix: '/api' });
await fastify.register(consentRoutes, { prefix: '/api/consents' });

// Start server
const start = async () => {
  try {
    const port = parseInt(process.env.API_PORT || '3000');
    const host = process.env.API_HOST || '0.0.0.0';

    await fastify.listen({ port, host });
    console.log(`Server running at http://${host}:${port}`);

    // Start background jobs
    startJobs();
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
