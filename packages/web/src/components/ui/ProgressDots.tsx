interface ProgressDotsProps {
  total?:   number;
  current:  number; // 1-based
  className?: string;
}

export default function ProgressDots({
  total   = 4,
  current,
  className = '',
}: ProgressDotsProps) {
  return (
    <div
      className={`flex items-center justify-center gap-3 ${className}`}
      role="progressbar"
      aria-valuenow={current}
      aria-valuemin={1}
      aria-valuemax={total}
      aria-label={`Step ${current} of ${total}`}
    >
      {Array.from({ length: total }, (_, i) => {
        const step     = i + 1;
        const isPast   = step < current;
        const isActive = step === current;

        return (
          <span
            key={step}
            className={[
              'rounded-full transition-all duration-300',
              isActive
                ? 'w-5 h-5 bg-primary-500 shadow-magic'
                : isPast
                  ? 'w-3 h-3 bg-primary-400'
                  : 'w-3 h-3 border-2 border-primary-300 bg-transparent',
            ].join(' ')}
          />
        );
      })}
    </div>
  );
}
