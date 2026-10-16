import { classNames } from '../lib/utils';

interface Insight {
  type: string;
  message: string;
  severity: 'info' | 'warning' | 'alert';
  data?: any;
}

interface InsightCardProps {
  insight: Insight;
  /** Who's reading: the patient gets a friendly tip, clinicians get the short version. */
  audience?: 'patient' | 'clinician';
}

const severityConfig = {
  info: { box: 'bg-blue-50 border-blue-200', icon: '👍' },
  warning: { box: 'bg-yellow-50 border-yellow-200', icon: '💡' },
  alert: { box: 'bg-red-50 border-red-200', icon: '⚠️' },
};

function patientTip(insight: Insight): string | null {
  switch (insight.type) {
    case 'missed_time_pattern':
      return insight.data?.timeSlot === 'evening'
        ? 'Keeping the box next to your toothbrush or on the dinner table can help.'
        : `Try linking your ${insight.data?.timeSlot ?? ''} dose to something you already do, like breakfast or the news.`;
    case 'weekend_pattern':
      return 'Weekends have a different rhythm. A note on the fridge can help.';
    case 'consecutive_misses':
    case 'declining_trend':
      return 'If the tablets are hard to take or make you feel unwell, tell your doctor. There may be another option.';
    case 'improving_trend':
      return 'Keep it up.';
    default:
      return null;
  }
}

export default function InsightCard({ insight, audience = 'clinician' }: InsightCardProps) {
  const config = severityConfig[insight.severity] ?? severityConfig.info;
  const tip = audience === 'patient' ? patientTip(insight) : null;

  return (
    <div className={classNames('rounded-xl border-2 p-4 flex items-start gap-3', config.box)}>
      <span className="text-2xl leading-none" aria-hidden="true">{config.icon}</span>
      <div className="flex-1">
        <p className="font-medium text-gray-900">{insight.message}</p>
        {tip && <p className="text-gray-700 mt-1">{tip}</p>}
      </div>
    </div>
  );
}
