import React from 'react';
import { LucideIcon } from 'lucide-react';

export type StatCardColor =
  | 'blue'
  | 'green'
  | 'purple'
  | 'orange'
  | 'red'
  | 'amber'
  | 'teal'
  | 'emerald'
  | 'indigo';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  color: StatCardColor | string;
  subtitle?: string;
  trend?: string;
  trendUp?: boolean;
  active?: boolean;
  onClick?: () => void;
}

const colorClasses: Record<string, { iconBg: string; iconText: string; activeBorder: string }> = {
  blue: { iconBg: 'bg-blue-50', iconText: 'text-blue-600', activeBorder: 'border-blue-400 ring-2 ring-blue-500/15' },
  green: { iconBg: 'bg-green-50', iconText: 'text-green-600', activeBorder: 'border-green-400 ring-2 ring-green-500/15' },
  emerald: { iconBg: 'bg-emerald-50', iconText: 'text-emerald-600', activeBorder: 'border-emerald-400 ring-2 ring-emerald-500/15' },
  purple: { iconBg: 'bg-purple-50', iconText: 'text-purple-600', activeBorder: 'border-purple-400 ring-2 ring-purple-500/15' },
  orange: { iconBg: 'bg-orange-50', iconText: 'text-orange-600', activeBorder: 'border-orange-400 ring-2 ring-orange-500/15' },
  amber: { iconBg: 'bg-amber-50', iconText: 'text-amber-600', activeBorder: 'border-amber-400 ring-2 ring-amber-500/15' },
  red: { iconBg: 'bg-red-50', iconText: 'text-red-600', activeBorder: 'border-red-400 ring-2 ring-red-500/15' },
  teal: { iconBg: 'bg-teal-50', iconText: 'text-teal-600', activeBorder: 'border-teal-400 ring-2 ring-teal-500/15' },
  indigo: { iconBg: 'bg-indigo-50', iconText: 'text-indigo-600', activeBorder: 'border-indigo-400 ring-2 ring-indigo-500/15' },
};

const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  icon: Icon,
  color,
  subtitle,
  trend,
  trendUp,
  active,
  onClick,
}) => {
  const palette = colorClasses[color] || {
    iconBg: 'bg-gray-100',
    iconText: 'text-gray-600',
    activeBorder: 'border-gray-300',
  };

  const isClickable = typeof onClick === 'function';

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isClickable) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <div
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={`bg-white p-3.5 sm:p-5 rounded-xl shadow-sm border transition-all ${
        active ? palette.activeBorder : 'border-gray-100'
      } ${
        isClickable
          ? 'cursor-pointer hover:shadow-md active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-blue-500/30'
          : 'hover:shadow-md'
      }`}
    >
      <div className="flex justify-between items-start gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 truncate">
            {title}
          </p>
          <h3 className="text-base sm:text-2xl font-bold text-gray-900 mt-0.5 sm:mt-1 truncate">
            {value}
          </h3>
          {subtitle && (
            <p className="text-[11px] sm:text-xs text-gray-500 mt-1 truncate">
              {subtitle}
            </p>
          )}
        </div>
        <div className={`p-2 sm:p-3 rounded-xl shrink-0 ${palette.iconBg} ${palette.iconText}`}>
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
      </div>

      {trend && (
        <div className="mt-3 flex items-center text-xs sm:text-sm">
          <span className={trendUp ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
            {trend}
          </span>
          <span className="text-gray-400 ml-2">vs last month</span>
        </div>
      )}
    </div>
  );
};

export default StatCard;
