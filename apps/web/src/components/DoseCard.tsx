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
  // Same rule as the server: a dose can be marked from 2 hours before it's due.
  // Showing "I took it" on the evening card at breakfast invited mistakes.
  const canMarkEarly = isWaiting && (!scheduledAt || new Date(scheduledAt).getTime() - Date.now() <= 2 * 60 * 60 * 1000);
  const isTaken = status === 'completed';
  const isSkipped = status === 'skipped';
  const isMissed = status === 'missed';

  const medicationImage = medication.imageUrl || getMedicationImage(medication.name);
  const confirmedTime = confirmedAt ? formatClockTime(confirmedAt) : null;

  // One plain sentence about where this dose stands, with a dot in its colour
  let statusLine: string;
  let tone: string;
  if (isTaken) {
    statusLine = adherenceStatus === 'taken_late'
      ? `Taken a bit late${confirmedTime ? `, at ${confirmedTime}` : ''}`
      : `Taken${confirmedTime ? ` at ${confirmedTime}` : ''}`;
    tone = 'text-primary-700';
  } else if (isSkipped) {
    statusLine = 'You skipped this one';
    tone = 'text-gray-600';
  } else if (isMissed) {
    statusLine = 'Not taken yet. Did you take it after all?';
    tone = 'text-red-700';
  } else if (status === 'snoozed') {
    statusLine = "We'll remind you again soon";
    tone = 'text-amber-800';
  } else if (isDueNow) {
    statusLine = 'Time to take this now';
    tone = 'text-primary-700';
  } else {
    statusLine = `Later today, at ${formatTime(scheduledTime)}`;
    tone = 'text-gray-600';
  }

  return (
    // Only the dose to take now gets the accent; done and later doses stay quiet
    <div className={classNames('card', isDueNow && 'border-2 border-primary-600')}>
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
          <p className="text-lg font-semibold text-gray-700">{formatTime(scheduledTime)}</p>
          <h3 className="text-xl font-semibold text-gray-900 break-words">
            {medication.name}{' '}
            {medication.strength && <span className="font-normal text-gray-600">{medication.strength}</span>}
          </h3>
          <p className="text-gray-700">{dosage}</p>
          {instructions && <p className="text-gray-600 mt-1">{instructions}</p>}
          <p className={classNames('flex items-start gap-2 mt-2 font-medium', tone)}>
            <span className="mt-2 w-2.5 h-2.5 rounded-full bg-current shrink-0" aria-hidden="true" />
            {statusLine}
          </p>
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
