import { classNames, formatTime, formatClockTime, getMedicationImage } from '../lib/utils';

interface DoseCardProps {
  id: string;
  medication: {
    name: string;
    strength?: string | null;
    form?: string | null;
    imageUrl?: string;
  };
  dosage: string;
  instructions?: string | null;
  scheduledTime: string;
  scheduledAt?: string;
  status: string;
  adherenceStatus?: string | null;
  confirmedAt?: string | null;
  onTaken?: () => void;
  onSnooze?: () => void;
  showActions?: boolean;
}

export default function DoseCard({
  medication,
  dosage,
  instructions,
  scheduledTime,
  scheduledAt,
  status,
  adherenceStatus,
  confirmedAt,
  onTaken,
  onSnooze,
  showActions = true,
}: DoseCardProps) {
  const isWaiting = status === 'pending' || status === 'snoozed';
  const isDueNow = isWaiting && (!scheduledAt || new Date(scheduledAt) <= new Date());
  const isLater = isWaiting && !isDueNow;
  // Same rule as the server: a dose can be marked from 2 hours before it's due.
  // Showing "I took it" on the evening card at breakfast invited mistakes.
  const canMarkEarly = isWaiting && (!scheduledAt || new Date(scheduledAt).getTime() - Date.now() <= 2 * 60 * 60 * 1000);
  const isTaken = status === 'completed';
  const isSkipped = status === 'skipped';
  const isMissed = status === 'missed';

  const medicationImage = medication.imageUrl || getMedicationImage(medication.name);
  const confirmedTime = confirmedAt ? formatClockTime(confirmedAt) : null;

  // One plain sentence about where this dose stands
  let statusLine: string;
  let badgeClass: string;
  if (isTaken) {
    statusLine = adherenceStatus === 'taken_late'
      ? `Taken a bit late${confirmedTime ? `, at ${confirmedTime}` : ''}`
      : `Taken${confirmedTime ? ` at ${confirmedTime}` : ''}`;
    badgeClass = 'badge-completed';
  } else if (isSkipped) {
    statusLine = 'You skipped this one';
    badgeClass = 'bg-gray-100 text-gray-700';
  } else if (isMissed) {
    statusLine = 'Not taken yet. Did you take it after all?';
    badgeClass = 'badge-missed';
  } else if (status === 'snoozed') {
    statusLine = "We'll remind you again soon";
    badgeClass = 'badge-snoozed';
  } else if (isDueNow) {
    statusLine = 'Time to take this now';
    badgeClass = 'badge-pending';
  } else {
    statusLine = `Later today, at ${formatTime(scheduledTime)}`;
    badgeClass = 'bg-gray-100 text-gray-700';
  }

  return (
    <div
      className={classNames(
        'card transition-all',
        isDueNow && 'border-l-4 border-l-blue-500',
        isTaken && 'border-l-4 border-l-green-500 bg-green-50/50',
        isSkipped && 'border-l-4 border-l-gray-300',
        isMissed && 'border-l-4 border-l-red-400 bg-red-50/40',
        isLater && 'opacity-90'
      )}
    >
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0">
          <div className="w-16 h-16 rounded-xl bg-gray-100 overflow-hidden flex items-center justify-center p-2">
            <img
              src={medicationImage}
              alt=""
              className="w-full h-full object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/medications/default-tablet.svg';
              }}
            />
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-lg font-semibold text-primary-700">{formatTime(scheduledTime)}</p>
          <h3 className="text-xl font-bold text-gray-900 break-words">
            {medication.name}{' '}
            {medication.strength && <span className="font-semibold text-gray-600">{medication.strength}</span>}
          </h3>
          <p className="text-gray-700">{dosage}</p>
          {instructions && <p className="text-gray-600 text-sm mt-1">{instructions}</p>}
          <span className={classNames('badge mt-2 !rounded-xl', badgeClass)}>{statusLine}</span>
        </div>
      </div>

      {showActions && isWaiting && canMarkEarly && (
        <div className="flex gap-3 mt-4">
          <button onClick={onTaken} className="btn btn-success btn-lg flex-1">
            I took it
          </button>
          {isDueNow && (
            <button onClick={onSnooze} className="btn btn-secondary flex-1">
              Remind me later
            </button>
          )}
        </div>
      )}

      {showActions && isMissed && (
        <div className="mt-4">
          <button onClick={onTaken} className="btn btn-success w-full">
            Yes, I took it
          </button>
        </div>
      )}
    </div>
  );
}
