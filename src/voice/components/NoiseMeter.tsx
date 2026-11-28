import clsx from 'clsx';
import { getActiveBarsCount, useNoiseMeter, type NoiseLevel } from '../noise';

export interface NoiseMeterProps {
  enabled?: boolean;
  db?: number;
  level?: NoiseLevel;
}

export function NoiseMeter({ enabled = true, db: propDb, level: propLevel }: NoiseMeterProps) {
  const live = useNoiseMeter(enabled && propDb === undefined);
  const db = propDb ?? live.db;
  const level = propLevel ?? live.level;
  const activeBars = getActiveBarsCount(db);

  const barHeights = ['h-2', 'h-3', 'h-4', 'h-5', 'h-6'];

  const pillBorder =
    level === 'loud'
      ? 'border-red-300 bg-red-50'
      : level === 'moderate'
        ? 'border-amber-300 bg-amber-50'
        : 'border-slate-200 bg-slate-50/90';

  const labelTone =
    level === 'loud'
      ? 'text-red-800'
      : level === 'moderate'
        ? 'text-amber-900'
        : 'text-slate-700';

  return (
    <div
      className={clsx(
        'inline-flex items-center gap-2.5 px-4 py-2 rounded-full border shadow-sm transition-colors',
        pillBorder
      )}
      aria-label={`Ambient noise ${db} dBFS (${level})`}
      data-testid="noise-meter"
      data-level={level}
    >
      <div className="flex items-end gap-1 h-6" aria-hidden="true">
        {barHeights.map((heightCls, idx) => {
          const active = idx < activeBars;
          const colorCls = !active
            ? 'bg-slate-300/70'
            : level === 'loud'
              ? 'bg-red-600'
              : level === 'moderate'
                ? 'bg-amber-500'
                : 'bg-teal-600';
          return (
            <span
              key={heightCls}
              className={clsx(
                'w-1.5 rounded-full transition-all duration-150',
                heightCls,
                colorCls
              )}
            />
          );
        })}
      </div>
      <span className={clsx('text-[16px] font-semibold font-mono tabular-nums whitespace-nowrap', labelTone)}>
        {level === 'loud' ? 'Loud' : level === 'moderate' ? 'Moderate' : 'Quiet'} · {Math.round(db)} dB
      </span>
    </div>
  );
}
