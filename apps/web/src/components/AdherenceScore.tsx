import { classNames } from '../lib/utils';

interface AdherenceScoreProps {
  score: number;
  riskLevel: 'good' | 'warning' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

export default function AdherenceScore({
  score,
  riskLevel,
  size = 'md',
  showLabel = true,
}: AdherenceScoreProps) {
  const sizeClasses = {
    sm: 'w-12 h-12 text-lg',
    md: 'w-20 h-20 text-2xl',
    lg: 'w-28 h-28 text-4xl',
  };

  const colorClasses = {
    good: 'text-green-600 border-green-500 bg-green-50',
    warning: 'text-yellow-600 border-yellow-500 bg-yellow-50',
    danger: 'text-red-600 border-red-500 bg-red-50',
  };

  const labelText = {
    good: 'On Track',
    warning: 'Needs Attention',
    danger: 'At Risk',
  };

  return (
    <div className="flex flex-col items-center">
      <div
        className={classNames(
          'rounded-full border-4 flex items-center justify-center font-bold',
          sizeClasses[size],
          colorClasses[riskLevel]
        )}
      >
        {score}%
      </div>
      {showLabel && (
        <span
          className={classNames(
            'mt-2 text-sm font-medium',
            riskLevel === 'good' ? 'text-green-600' :
            riskLevel === 'warning' ? 'text-yellow-600' :
            'text-red-600'
          )}
        >
          {labelText[riskLevel]}
        </span>
      )}
    </div>
  );
}
