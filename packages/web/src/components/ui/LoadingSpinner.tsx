type Size  = 'sm' | 'md' | 'lg';
type Color = 'primary' | 'secondary' | 'white' | 'accent';

interface LoadingSpinnerProps {
  size?:  Size;
  color?: Color;
  className?: string;
}

const sizeMap: Record<Size, string> = {
  sm:  'h-4 w-4 border-2',
  md:  'h-8 w-8 border-[3px]',
  lg:  'h-14 w-14 border-4',
};

const colorMap: Record<Color, string> = {
  primary:   'border-primary-500 border-t-transparent',
  secondary: 'border-secondary-500 border-t-transparent',
  accent:    'border-accent-500 border-t-transparent',
  white:     'border-white border-t-transparent',
};

export default function LoadingSpinner({
  size  = 'md',
  color = 'primary',
  className = '',
}: LoadingSpinnerProps) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={[
        'inline-block rounded-full animate-spin',
        sizeMap[size],
        colorMap[color],
        className,
      ].join(' ')}
    />
  );
}
