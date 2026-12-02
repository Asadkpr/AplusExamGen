import React from 'react';
import { Clock, Minus, Plus } from 'lucide-react';

export interface ParsedDuration {
  hours: number;
  minutes: number;
}

const MAX_HOURS = 4;
const MINUTE_STEP = 5;

/**
 * Parses stored timeAllowed strings like "2:30 Hours", "1:00 Hour", "45 Mins", "2 Hours 15 Mins"
 * into normalized { hours (0-4), minutes (0, 5, ..., 55) }.
 */
export const parseTimeAllowed = (value?: string): ParsedDuration => {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return { hours: 2, minutes: 0 };

  let hours = 0;
  let minutes = 0;

  // Format like "2:30", "2:30 hours", "0:45 hrs"
  const colonMatch = raw.match(/(\d+)\s*:\s*(\d{1,2})/);
  if (colonMatch) {
    hours = parseInt(colonMatch[1], 10) || 0;
    minutes = parseInt(colonMatch[2], 10) || 0;
  } else {
    const hrMatch = raw.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b/);
    const minMatch = raw.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
    if (hrMatch || minMatch) {
      hours = hrMatch ? parseInt(hrMatch[1], 10) || 0 : 0;
      minutes = minMatch ? parseInt(minMatch[1], 10) || 0 : 0;
    } else {
      const plainNum = parseInt(raw, 10);
      if (!isNaN(plainNum)) {
        if (plainNum <= MAX_HOURS) {
          hours = plainNum;
        } else {
          hours = Math.floor(plainNum / 60);
          minutes = plainNum % 60;
        }
      } else {
        return { hours: 2, minutes: 0 };
      }
    }
  }

  // Normalize overflow minutes into hours
  if (minutes >= 60) {
    hours += Math.floor(minutes / 60);
    minutes = minutes % 60;
  }

  // Clamp hours to [0, MAX_HOURS]
  hours = Math.max(0, Math.min(MAX_HOURS, hours));

  // Snap minutes to nearest 5-minute step within [0, 55]
  minutes = Math.round(minutes / MINUTE_STEP) * MINUTE_STEP;
  if (minutes >= 60) {
    if (hours < MAX_HOURS) {
      hours += 1;
      minutes = 0;
    } else {
      minutes = 55;
    }
  }
  minutes = Math.max(0, Math.min(55, minutes));

  // Never allow 0:00
  if (hours === 0 && minutes === 0) {
    minutes = 30;
  }

  return { hours, minutes };
};

/**
 * Formats { hours, minutes } into a clean exam-header string.
 */
export const formatTimeAllowed = (hours: number, minutes: number): string => {
  const safeHours = Math.max(0, Math.min(MAX_HOURS, hours));
  const safeMinutes = Math.max(0, Math.min(55, Math.round(minutes / MINUTE_STEP) * MINUTE_STEP));

  if (safeHours === 0) {
    const minVal = safeMinutes > 0 ? safeMinutes : MINUTE_STEP;
    return `${minVal} Mins`;
  }

  const mm = String(safeMinutes).padStart(2, '0');
  if (safeHours === 1 && safeMinutes === 0) {
    return '1:00 Hour';
  }
  return `${safeHours}:${mm} Hours`;
};

interface TimeDurationPickerProps {
  value: string;
  onChange: (nextFormattedValue: string) => void;
  label?: string;
  compact?: boolean;
}

export const TimeDurationPicker: React.FC<TimeDurationPickerProps> = ({
  value,
  onChange,
  label = 'Time Allowed',
  compact = false
}) => {
  const { hours, minutes } = parseTimeAllowed(value);

  const handleHoursDelta = (delta: number) => {
    const nextHours = Math.max(0, Math.min(MAX_HOURS, hours + delta));
    let nextMinutes = minutes;
    if (nextHours === 0 && nextMinutes === 0) {
      nextMinutes = 30;
    }
    onChange(formatTimeAllowed(nextHours, nextMinutes));
  };

  const handleMinutesDelta = (delta: number) => {
    // Cycle minutes in steps of 5: 00, 05, 10, ..., 55, 00
    let nextMinutes = (minutes + delta * MINUTE_STEP + 60) % 60;
    // If hours === 0, skip 00 so total duration is never 0:00
    if (hours === 0 && nextMinutes === 0) {
      nextMinutes = delta > 0 ? MINUTE_STEP : 55;
    }
    onChange(formatTimeAllowed(hours, nextMinutes));
  };

  const displayPreview = formatTimeAllowed(hours, minutes);

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label
          className={
            compact
              ? 'text-[10px] font-black uppercase text-theme-text-muted tracking-wider flex items-center gap-1'
              : 'text-sm font-bold text-theme-text-main uppercase tracking-widest flex items-center gap-1.5'
          }
        >
          <Clock size={compact ? 12 : 15} className="text-gold-500 shrink-0" />
          <span>{label}</span>
        </label>
        <span
          className={
            compact
              ? 'text-[10px] font-black text-[#94703C] tabular-nums whitespace-nowrap'
              : 'text-xs font-black text-[#94703C] bg-[#FBF6EE] border border-[#E6D5B8] px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap'
          }
        >
          {displayPreview}
        </span>
      </div>

      <div
        className={`flex items-center gap-1.5 bg-gray-800 border border-gray-700 rounded-lg ${
          compact ? 'p-1' : 'p-2 rounded-xl bg-gray-900'
        }`}
      >
        {/* HOURS STEPPER (0–4 max) */}
        <div className="flex-1 flex items-center justify-between gap-1 bg-gray-900/70 border border-gray-700/80 rounded-md px-1.5 py-1">
          <button
            type="button"
            onClick={() => handleHoursDelta(-1)}
            disabled={hours <= 0}
            title="Decrease Hours"
            aria-label="Decrease Hours"
            className={`flex items-center justify-center rounded border transition-colors ${
              compact ? 'w-6 h-6' : 'w-8 h-8'
            } ${
              hours <= 0
                ? 'border-gray-700 text-gray-500 opacity-40 cursor-not-allowed'
                : 'border-gold-500/40 bg-gold-500/10 text-gold-500 hover:bg-gold-500 hover:text-black cursor-pointer'
            }`}
          >
            <Minus size={compact ? 12 : 14} strokeWidth={2.75} />
          </button>

          <div className="text-center leading-tight min-w-[34px]">
            <span className={`${compact ? 'text-xs' : 'text-sm'} font-black text-theme-text-main tabular-nums block`}>
              {hours}
            </span>
            <span className="text-[8px] font-black uppercase tracking-wider text-theme-text-muted block">
              Hrs
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleHoursDelta(1)}
            disabled={hours >= MAX_HOURS}
            title="Increase Hours (Max 4)"
            aria-label="Increase Hours"
            className={`flex items-center justify-center rounded border transition-colors ${
              compact ? 'w-6 h-6' : 'w-8 h-8'
            } ${
              hours >= MAX_HOURS
                ? 'border-gray-700 text-gray-500 opacity-40 cursor-not-allowed'
                : 'border-gold-500/40 bg-gold-500/10 text-gold-500 hover:bg-gold-500 hover:text-black cursor-pointer'
            }`}
          >
            <Plus size={compact ? 12 : 14} strokeWidth={2.75} />
          </button>
        </div>

        <span className="font-black text-theme-text-muted text-sm select-none">:</span>

        {/* MINUTES STEPPER (00, 05, 10, ..., 55) */}
        <div className="flex-1 flex items-center justify-between gap-1 bg-gray-900/70 border border-gray-700/80 rounded-md px-1.5 py-1">
          <button
            type="button"
            onClick={() => handleMinutesDelta(-1)}
            title="Decrease Minutes by 5"
            aria-label="Decrease Minutes"
            className={`flex items-center justify-center rounded border border-gold-500/40 bg-gold-500/10 text-gold-500 hover:bg-gold-500 hover:text-black transition-colors cursor-pointer ${
              compact ? 'w-6 h-6' : 'w-8 h-8'
            }`}
          >
            <Minus size={compact ? 12 : 14} strokeWidth={2.75} />
          </button>

          <div className="text-center leading-tight min-w-[34px]">
            <span className={`${compact ? 'text-xs' : 'text-sm'} font-black text-theme-text-main tabular-nums block`}>
              {String(minutes).padStart(2, '0')}
            </span>
            <span className="text-[8px] font-black uppercase tracking-wider text-theme-text-muted block">
              Min
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleMinutesDelta(1)}
            title="Increase Minutes by 5"
            aria-label="Increase Minutes"
            className={`flex items-center justify-center rounded border border-gold-500/40 bg-gold-500/10 text-gold-500 hover:bg-gold-500 hover:text-black transition-colors cursor-pointer ${
              compact ? 'w-6 h-6' : 'w-8 h-8'
            }`}
          >
            <Plus size={compact ? 12 : 14} strokeWidth={2.75} />
          </button>
        </div>
      </div>
    </div>
  );
};
