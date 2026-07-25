import React, { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

interface FormFieldProps {
  label: string;
  name?: string;
  required?: boolean;
  error?: string | null;
  children: ReactNode;
  key?: React.Key;
}

export default function FormField({ label, name, required, error, children }: FormFieldProps) {
  return (
    <div 
      id={`field-wrap-${name || label.toLowerCase().replace(/\s+/g, '-')}`} 
      className="flex flex-col w-full"
    >
      <label className="font-sans text-[13px] font-medium text-text-primary mb-[6px] flex items-center gap-1 leading-none select-none">
        {label}
        {required && <span className="text-danger-crimson font-medium"> *</span>}
      </label>
      <div className="relative">
        {children}
      </div>
      {error && (
        <div 
          id={`error-${name || label.toLowerCase().replace(/\s+/g, '-')}`} 
          className="font-sans text-[12px] text-danger-crimson flex items-center gap-1 animate-fade-in mt-[4px] leading-tight"
        >
          <AlertCircle size={12} className="inline shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
