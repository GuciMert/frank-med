import { api } from './api';

export type PushSetupResult = 'enabled' | 'unsupported' | 'denied' | 'not-configured' | 'error';

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/**
 * Asks for notification permission (if needed) and registers this device
 * with the server. Call it from a button click: browsers block permission
 * prompts that don't come from something the person did.
 */
export async function setupPushNotifications(): Promise<PushSetupResult> {
  if (!pushSupported()) return 'unsupported';

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';

    const { publicKey } = await api.get<{ publicKey: string }>('/notifications/vapid-public-key');
    if (!publicKey) return 'not-configured';

    // No service worker in dev mode, so don't wait forever for one
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
    ]);
    if (!registration) return 'unsupported';

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
    }

    const json = subscription.toJSON();
    await api.post('/notifications/push-subscriptions', {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
    });

    return 'enabled';
  } catch (error) {
    console.error('Error setting up push notifications:', error);
    return 'error';
  }
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
  ]);
  return registration ? registration.pushManager.getSubscription() : null;
}

/** True only if this device is really subscribed, not just "permission granted". */
export async function isPushActiveOnThisDevice(): Promise<boolean> {
  try {
    return (await currentSubscription()) !== null;
  } catch {
    return false;
  }
}

/**
 * Stop reminders on this device. Called on sign-out, otherwise the next
 * person using the tablet keeps getting the previous person's reminders
 * (with medicine names on the lock screen).
 * Must run while the session token is still valid.
 */
export async function disablePushOnThisDevice(): Promise<void> {
  try {
    const subscription = await currentSubscription();
    if (!subscription) return;
    await api.delete('/notifications/push-subscriptions', { endpoint: subscription.endpoint }).catch(() => {});
    await subscription.unsubscribe();
  } catch (error) {
    console.warn('Could not turn off reminders on this device:', error);
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
