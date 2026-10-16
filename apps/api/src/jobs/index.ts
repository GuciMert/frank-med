import cron from 'node-cron';
import { generateDoseEvents } from './generate-dose-events.js';
import { sendReminders } from './send-reminders.js';
import { detectMissedDoses } from './detect-missed-doses.js';
import { processNotificationQueue } from './process-notifications.js';

// A slow run (big queue, slow push service) must not overlap with the next
// one, or the same reminder can be sent twice.
const running = new Set<string>();
function exclusive(name: string, job: () => Promise<void>) {
  return async () => {
    if (running.has(name)) return;
    running.add(name);
    try {
      await job();
    } catch (error) {
      console.error(`[Job] ${name} failed:`, error);
    } finally {
      running.delete(name);
    }
  };
}

export function startJobs() {
  console.log('Starting background jobs...');

  // Every hour, create today's and tomorrow's doses. Running hourly (not once
  // at midnight) keeps things right for patients in any time zone and picks
  // up anything a restart missed. Existing doses are never duplicated.
  cron.schedule('5 * * * *', exclusive('generate-dose-events', generateDoseEvents));

  cron.schedule('* * * * *', exclusive('send-reminders', sendReminders));
  cron.schedule('*/5 * * * *', exclusive('detect-missed-doses', detectMissedDoses));
  cron.schedule('*/30 * * * * *', exclusive('process-notifications', processNotificationQueue));

  // And once shortly after startup
  setTimeout(exclusive('generate-dose-events', generateDoseEvents), 5000);

  console.log('Background jobs started.');
}
