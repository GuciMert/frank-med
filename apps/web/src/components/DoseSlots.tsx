import { classNames, formatTime } from '../lib/utils';

interface DoseSlotsProps {
  doses: { time: string; status: string }[];
}

// FrankMed's signature: the day drawn like a pill box. One compartment per time
// of day, one dot per medicine in it. A dot fills in when that dose is taken.
export default function DoseSlots({ doses }: DoseSlotsProps) {
  const slots = new Map<string, string[]>();
  for (const dose of doses) {
    if (dose.status === 'cancelled') continue;
    slots.set(dose.time, [...(slots.get(dose.time) ?? []), dose.status]);
  }
  if (slots.size === 0) return null;

  return (
    <ul className="flex gap-3">
      {[...slots].map(([time, statuses]) => {
        const taken = statuses.filter((s) => s === 'completed').length;
        const missed = statuses.filter((s) => s === 'missed').length;
        const allTaken = taken === statuses.length;
        return (
          <li key={time} className="flex-1 max-w-[96px] text-center">
            <div
              aria-hidden="true"
              className={classNames(
                'h-14 rounded-xl border-2 flex flex-wrap items-center justify-center content-center gap-1.5 px-2',
                allTaken ? 'bg-primary-50 border-primary-600' : 'bg-white border-gray-400'
              )}
            >
              {statuses.map((status, i) => (
                <span key={i} className={classNames('w-3.5 h-3.5 rounded-full', dotStyle(status))} />
              ))}
            </div>
            <p className="mt-1 text-sm text-gray-700">{formatTime(time)}</p>
            <p className="sr-only">
              {taken} of {statuses.length} taken{missed > 0 ? `, ${missed} missed` : ''}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function dotStyle(status: string) {
  if (status === 'completed') return 'bg-primary-600';
  if (status === 'missed') return 'border-2 border-red-700';
  if (status === 'skipped') return 'bg-gray-400';
  return 'border-2 border-gray-400'; // still to take
}
