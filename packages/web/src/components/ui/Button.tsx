import React from 'react';
import LoadingSpinner from './LoadingSpinner';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size    = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  children: React.ReactNode;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-primary-500 text-white shadow-md hover:bg-primary-600 active:bg-primary-700 ' +
    'disabled:bg-primary-200 disabled:text-primary-400 disabled:shadow-none ' +
    'focus-visible:ring-4 focus-visible:ring-primary-300',
  secondary:
    'bg-white text-primary-600 border-2 border-primary-400 hover:bg-primary-50 ' +
    'active:bg-primary-100 disabled:opacity-40 disabled:cursor-not-allowed ' +
    'focus-visible:ring-4 focus-visible:ring-primary-300',
  ghost:
    'bg-transparent text-primary-600 hover:bg-primary-50 active:bg-primary-100 ' +
    'disabled:opacity-40 disabled:cursor-not-allowed ' +
    'focus-visible:ring-4 focus-visible:ring-primary-300',
};

const sizeClasses: Record<Size, string> = {
  sm:  'px-4 py-2 text-sm rounded-2xl gap-1.5',
  md:  'px-6 py-3 text-base rounded-3xl gap-2',
  lg:  'px-8 py-4 text-lg rounded-3xl gap-2.5',
};

export default function Button({
  variant  = 'primary',
  size     = 'md',
  loading  = false,
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      {...rest}
      disabled={isDisabled}
      className={[
        'btn-base font-bold transition-all duration-200 select-none',
        variantClasses[variant],
        sizeClasses[size],
        isDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
        className,
      ].join(' ')}
    >
      {loading && (
        <LoadingSpinner
          size="sm"
          color={variant === 'primary' ? 'white' : 'primary'}
        />
      )}
      {children}
    </button>
  );
}
