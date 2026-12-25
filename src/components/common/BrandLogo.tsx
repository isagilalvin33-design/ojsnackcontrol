import React from 'react';
import logoUrl from '../../assets/images/julienne_logo.jpeg';

interface BrandLogoProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'full' | 'mark' | 'badge';
  subtitle?: string;
  inverted?: boolean;
}

export const LOGO_PATH = logoUrl;

export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = '',
  size = 'md',
  variant = 'full',
  subtitle,
  inverted = false,
}) => {
  const sizeMap = {
    xs: 'w-6 h-6',
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16',
  };

  const currentSize = sizeMap[size];

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      <img
        src={LOGO_PATH}
        alt="Julienne General Enterprises Logo"
        referrerPolicy="no-referrer"
        className={`${currentSize} rounded-full object-contain shadow-sm border border-amber-400/40 bg-white p-0.5 ${variant === 'mark' ? '' : 'ring-1 ring-amber-500/20'}`}
      />
      {subtitle && variant !== 'mark' && (
        <span className={`absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border px-2 py-0.5 text-[8px] font-black uppercase tracking-[0.18em] ${inverted ? 'border-slate-300 bg-white text-slate-800' : 'border-amber-500/30 bg-slate-950/80 text-amber-300'}`}>
          {subtitle}
        </span>
      )}
    </div>
  );
};
