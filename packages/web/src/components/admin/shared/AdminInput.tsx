import type { InputHTMLAttributes, TextareaHTMLAttributes, SelectHTMLAttributes } from 'react';

interface AdminInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

interface AdminTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

interface AdminSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

const inputClass = `w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900
  bg-white focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent
  disabled:bg-gray-50 disabled:text-gray-400 min-h-0`;

export function AdminInput({ label, error, className = '', ...props }: AdminInputProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-xs font-medium text-gray-600 uppercase tracking-wide">{label}</label>}
      <input className={`${inputClass} ${className}`} {...props} />
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

export function AdminTextarea({ label, error, className = '', ...props }: AdminTextareaProps) {
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-xs font-medium text-gray-600 uppercase tracking-wide">{label}</label>}
      <textarea className={`${inputClass} resize-y min-h-[80px] ${className}`} {...props} />
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

export function AdminSelect({
  label,
  error,
  className = '',
  children,
  ...props
}: AdminSelectProps & { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-xs font-medium text-gray-600 uppercase tracking-wide">{label}</label>}
      <select className={`${inputClass} ${className}`} {...props}>
        {children}
      </select>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
