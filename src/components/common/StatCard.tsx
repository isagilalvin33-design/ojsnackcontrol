import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string;
  subtext?: string;
  trend?: string;
  trendPositive?: boolean;
  icon?: LucideIcon;
  variant?: 'default' | 'accent' | 'success' | 'alert';
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtext,
  trend,
  trendPositive,
  icon: Icon,
  variant = 'default',
}) => {
  const getIconColor = () => {
    switch (variant) {
      case 'accent':
        return 'bg-amber-500/10 text-amber-600 border-amber-200/60';
      case 'success':
        return 'bg-emerald-500/10 text-emerald-600 border-emerald-200/60';
      case 'alert':
        return 'bg-rose-500/10 text-rose-600 border-rose-200/60';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200/60';
    }
  };

  return (
    <div className="bg-white border border-slate-200/80 hover:border-slate-300 rounded-2xl p-3 sm:p-5 shadow-xs hover:shadow-sm transition-all duration-150 flex flex-col justify-between group min-w-0">
      <div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wide sm:tracking-wider">
            {label}
          </span>
          {Icon && (
            <div className={`hidden sm:flex w-9 h-9 rounded-xl border items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${getIconColor()}`}>
              <Icon className="w-4 h-4" />
            </div>
          )}
        </div>
        <div className="mt-2 sm:mt-3 text-base min-[390px]:text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums font-mono leading-tight break-words">
          {value}
        </div>
      </div>

      {(subtext || trend) && (
        <div className="mt-2 sm:mt-3.5 pt-2 sm:pt-3 border-t border-slate-100 flex items-center justify-between gap-1 text-[10px] sm:text-xs text-slate-500">
          <span className="truncate text-slate-500 font-medium">{subtext}</span>
          {trend && (
            <span
              className={`font-semibold tabular-nums shrink-0 ml-1 sm:ml-2 px-1.5 py-0.5 rounded text-[9px] sm:text-[11px] font-mono ${
                trendPositive === true
                  ? 'bg-emerald-50 text-emerald-700'
                  : trendPositive === false
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {trend}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
