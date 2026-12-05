import { classNames } from '../lib/utils';

interface AdherenceScoreProps {
  score: number;
  riskLevel: 'good' | 'warning' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

// The figure in plain type; a small dot and word carry the risk level
export default function AdherenceScore({
  score,
  riskLevel,
  size = 'md',
  showLabel = true,
}: AdherenceScoreProps) {
  const sizeClasses = {
    sm: 'text-xl',
    md: 'text-3xl',
    lg: 'text-4xl',
  };

  const dotClasses = {
    good: 'bg-primary-600',
    warning: 'bg-amber-600',
    danger: 'bg-red-700',
  };

  const labelText = {
    good: 'On track',
    warning: 'Needs attention',
    danger: 'At risk',
  };

  return (
    <div className="flex flex-col items-end text-right shrink-0">
      <span className={classNames('font-semibold text-gray-900 leading-none', sizeClasses[size])}>{score}%</span>
      <span className="mt-1 flex items-center gap-2 text-sm font-medium text-gray-700">
        <span className={classNames('w-2.5 h-2.5 rounded-full', dotClasses[riskLevel])} aria-hidden="true" />
        {showLabel ? labelText[riskLevel] : <span className="sr-only">{labelText[riskLevel]}</span>}
      </span>
    </div>
  );
}
