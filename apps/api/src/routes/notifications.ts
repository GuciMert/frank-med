import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { pushSubscriptionSchema, notificationPreferencesSchema } from '@frank-med/shared';

export async function notificationRoutes(fastify: FastifyInstance) {
  // Register push subscription
  fastify.post('/push-subscriptions', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const body = pushSubscriptionSchema.parse(request.body);
    const now = new Date().toISOString();

    // Check if subscription already exists
    const existingResults = await db
      .select()
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.endpoint, body.endpoint));
    const existing = existingResults[0];

    if (existing) {
      // Update existing
      await db.update(schema.pushSubscriptions)
        .set({
          userId: user.id,
          p256dhKey: body.keys.p256dh,
          authKey: body.keys.auth,
          isActive: true,
          lastUsedAt: now,
        })
        .where(eq(schema.pushSubscriptions.id, existing.id));

      return { success: true, message: 'Subscription updated' };
    }

    // Create new subscription
    await db.insert(schema.pushSubscriptions).values({
      id: nanoid(),
      userId: user.id,
      endpoint: body.endpoint,
      p256dhKey: body.keys.p256dh,
      authKey: body.keys.auth,
      userAgent: request.headers['user-agent'],
      isActive: true,
      createdAt: now,
      lastUsedAt: now,
    });

    return reply.status(201).send({ success: true, message: 'Subscription registered' });
  });

  // Delete push subscription
  fastify.delete('/push-subscriptions', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Body: { endpoint: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { endpoint } = request.body as { endpoint: string };

    await db.update(schema.pushSubscriptions)
      .set({ isActive: false })
      .where(and(
        eq(schema.pushSubscriptions.endpoint, endpoint),
        eq(schema.pushSubscriptions.userId, user.id)
      ));

    return { success: true, message: 'Subscription removed' };
  });

  // Get notification preferences
  fastify.get('/preferences', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest) => {
    const user = (request as any).user;

    const prefsResults = await db
      .select()
      .from(schema.notificationPreferences)
      .where(eq(schema.notificationPreferences.userId, user.id));
    const prefs = prefsResults[0];

    if (!prefs) {
      // Return defaults
      return {
        enableWebPush: true,
        enableEmail: true,
        enableSms: false,
        quietHoursStart: null,
        quietHoursEnd: null,
      };
    }

    return {
      enableWebPush: prefs.enableWebPush,
      enableEmail: prefs.enableEmail,
      enableSms: prefs.enableSms,
      quietHoursStart: prefs.quietHoursStart,
      quietHoursEnd: prefs.quietHoursEnd,
    };
  });

  // Update notification preferences
  fastify.patch('/preferences', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const body = notificationPreferencesSchema.partial().parse(request.body);
    const now = new Date().toISOString();

    const existingResults = await db
      .select()
      .from(schema.notificationPreferences)
      .where(eq(schema.notificationPreferences.userId, user.id));
    const existing = existingResults[0];

    if (existing) {
      await db.update(schema.notificationPreferences)
        .set({ ...body, updatedAt: now })
        .where(eq(schema.notificationPreferences.userId, user.id));
    } else {
      await db.insert(schema.notificationPreferences).values({
        id: nanoid(),
        userId: user.id,
        enableWebPush: body.enableWebPush ?? true,
        enableEmail: body.enableEmail ?? true,
        enableSms: body.enableSms ?? false,
        quietHoursStart: body.quietHoursStart,
        quietHoursEnd: body.quietHoursEnd,
        updatedAt: now,
      });
    }

    return { success: true, message: 'Preferences updated' };
  });

  // Get VAPID public key for push notifications
  fastify.get('/vapid-public-key', async () => {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY || '',
    };
  });
}
