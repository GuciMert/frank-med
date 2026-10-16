import { db, schema } from '../db/index.js';
import { eq, and, lte } from 'drizzle-orm';
import webpush from 'web-push';

// Configure web push
const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidEmail = process.env.VAPID_EMAIL || 'mailto:admin@example.com';

if (vapidPublicKey && vapidPrivateKey) {
  webpush.setVapidDetails(vapidEmail, vapidPublicKey, vapidPrivateKey);
}

export async function processNotificationQueue() {
  const now = new Date();
  const nowIso = now.toISOString();

  // Get pending notifications
  const pending = await db
    .select()
    .from(schema.notificationQueue)
    .where(
      and(
        eq(schema.notificationQueue.status, 'pending'),
        lte(schema.notificationQueue.scheduledFor, nowIso)
      )
    )
    .limit(50);

  for (const notification of pending) {
    const channels = JSON.parse(notification.channels) as string[];

    try {
      let delivered = false;
      for (const channel of channels) {
        if (channel === 'web_push') {
          delivered = (await sendWebPush(notification)) || delivered;
        } else if (channel === 'email') {
          delivered = (await sendEmail(notification)) || delivered;
        }
        // SMS can be added later
      }

      // Only call it "sent" if it actually reached someone, otherwise the
      // app believes Frank was reminded when he never was.
      await db.update(schema.notificationQueue)
        .set({
          status: delivered ? 'sent' : 'failed',
          errorMessage: delivered ? null : 'Nothing could deliver it (no push subscription, email not set up)',
          sentAt: nowIso,
          attempts: notification.attempts + 1,
          lastAttemptAt: nowIso,
        })
        .where(eq(schema.notificationQueue.id, notification.id));
    } catch (error: any) {
      console.error(`[Notification] Error sending notification ${notification.id}:`, error.message);

      const newAttempts = notification.attempts + 1;
      const newStatus = newAttempts >= 3 ? 'failed' : 'pending';

      await db.update(schema.notificationQueue)
        .set({
          status: newStatus,
          attempts: newAttempts,
          lastAttemptAt: nowIso,
          errorMessage: error.message,
        })
        .where(eq(schema.notificationQueue.id, notification.id));
    }
  }
}

/** Returns true if at least one device received it. */
async function sendWebPush(notification: typeof schema.notificationQueue.$inferSelect): Promise<boolean> {
  if (!vapidPublicKey || !vapidPrivateKey) {
    console.log('[WebPush] VAPID keys not configured, skipping push notification');
    return false;
  }

  // Get user's push subscriptions
  const subscriptions = await db
    .select()
    .from(schema.pushSubscriptions)
    .where(
      and(
        eq(schema.pushSubscriptions.userId, notification.recipientId),
        eq(schema.pushSubscriptions.isActive, true)
      )
    );

  if (subscriptions.length === 0) {
    console.log(`[WebPush] No active subscriptions for user ${notification.recipientId}`);
    return false;
  }

  const data = notification.data ? JSON.parse(notification.data) : {};

  const payload = JSON.stringify({
    title: notification.title,
    body: notification.body,
    icon: '/icons/pill-192.svg',
    badge: '/icons/pill-192.svg',
    // One tag per dose. With a shared tag, three medicines due at 08:00
    // replaced each other and Frank only ever saw the last one.
    tag: notification.relatedDoseEvent ? `${notification.notificationType}-${notification.relatedDoseEvent}` : notification.id,
    renotify: true,
    data: {
      ...data,
      url: data.actionUrl || '/',
    },
    requireInteraction: notification.priority === 'high',
    actions: [
      { action: 'open', title: 'Open FrankMed' },
    ],
  });

  const now = new Date().toISOString();
  let deliveredTo = 0;
  let lastError: any = null;

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dhKey,
            auth: sub.authKey,
          },
        },
        payload
      );

      deliveredTo++;
      await db.update(schema.pushSubscriptions)
        .set({ lastUsedAt: now })
        .where(eq(schema.pushSubscriptions.id, sub.id));
    } catch (error: any) {
      if (error.statusCode === 410) {
        // Subscription expired, mark as inactive
        await db.update(schema.pushSubscriptions)
          .set({ isActive: false })
          .where(eq(schema.pushSubscriptions.id, sub.id));
        console.log(`[WebPush] Subscription ${sub.id} expired, marked inactive`);
      } else {
        // Keep going: one broken phone shouldn't stop the tablet getting it.
        // (Throwing here used to make the retry re-send to every device.)
        lastError = error;
        console.error(`[WebPush] Sending to subscription ${sub.id} failed:`, error.message);
      }
    }
  }

  if (deliveredTo === 0 && lastError) throw lastError;
  return deliveredTo > 0;
}

/** Returns true if the email was handed to a mail provider. */
async function sendEmail(notification: typeof schema.notificationQueue.$inferSelect): Promise<boolean> {
  // Get user email
  const users = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, notification.recipientId));
  const user = users[0];

  if (!user?.email) {
    console.log(`[Email] No email for user ${notification.recipientId}`);
    return false;
  }

  // For now, just log the email (implement actual sending with Resend/SendGrid)
  console.log(`[Email] Would send to ${user.email}:`);
  console.log(`  Subject: ${notification.title}`);
  console.log(`  Body: ${notification.body}`);

  // Nothing is really sent yet, so don't count it as delivered.
  return false;

  // TODO: Implement actual email sending
  // Example with Resend:
  // const resend = new Resend(process.env.RESEND_API_KEY);
  // await resend.emails.send({
  //   from: 'FrankMed <notifications@frankmed.app>',
  //   to: user.email,
  //   subject: notification.title,
  //   text: notification.body,
  // });
}
