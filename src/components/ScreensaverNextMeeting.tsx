import { CalendarClock } from 'lucide-react';
import type { CalendarEvent } from '@/types';

export interface ScreensaverMeetings {
  now: CalendarEvent | null;
  later: CalendarEvent | null;
}

// Show one in-progress meeting and the next meeting starting today, independently.
// An ongoing event may have started yesterday; tomorrow's upcoming events are excluded.
export function findScreensaverMeetingsToday(events: CalendarEvent[], now: Date): ScreensaverMeetings {
  const today = now.toDateString();
  const nowMs = now.getTime();
  let current: CalendarEvent | null = null;
  let currentStart = -Infinity;
  let upcoming: CalendarEvent | null = null;
  let upcomingStart = Infinity;

  for (const event of events) {
    if (event.isAllDay) continue;

    const start = new Date(event.start);
    const startMs = start.getTime();
    const endMs = new Date(event.end).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    if (startMs <= nowMs && nowMs < endMs && startMs > currentStart) {
      // For overlapping meetings, the most recently started one is most relevant.
      current = event;
      currentStart = startMs;
    } else if (startMs > nowMs && start.toDateString() === today && startMs < upcomingStart) {
      upcoming = event;
      upcomingStart = startMs;
    }
  }

  return { now: current, later: upcoming };
}

function formatClockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function countdownTo(start: string, now: Date): string {
  const minutes = Math.max(1, Math.ceil((new Date(start).getTime() - now.getTime()) / 60000));
  return minutes < 60
    ? 'in ' + minutes + 'm'
    : 'in ' + Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '');
}

// Consistent large-type meeting cards for the clock and ambient screensavers.
// We cannot rely on Tailwind's lg: breakpoint here: portrait mode rotates an
// underlying landscape Chromium viewport, so media queries see the wrong axes.
export function ScreensaverMeetingReminders({
  meetings,
  now,
  light = false,
  portrait = false,
  floating = false,
}: {
  meetings: ScreensaverMeetings;
  now: Date;
  light?: boolean;
  portrait?: boolean;
  floating?: boolean;
}) {
  const { now: active, later } = meetings;
  if (!active && !later) return null;

  const soon = Boolean(later && new Date(later.start).getTime() - now.getTime() <= 15 * 60000);
  const events = [
    ...(active ? [{ event: active, state: 'now' as const }] : []),
    ...(later ? [{ event: later, state: 'later' as const }] : []),
  ];

  return (
    <div
      data-screensaver-meeting-reminders
      data-ambient-meetings={floating ? 'true' : undefined}
      data-meeting-layout={portrait ? 'portrait' : 'landscape'}
      className={floating
        ? 'relative z-20 w-full shrink-0'
        : (light ? 'border-[#b5b2a8] bg-[#ddd9ce] text-[#252723]' : 'border-white/10 bg-[#0b0e0d] text-[#f0eadc]') +
          ' relative z-20 w-full shrink-0 border-t px-6 py-4'}
    >
      <div className={'mx-auto grid w-full items-stretch gap-3 ' +
        (portrait ? 'grid-cols-1' : events.length > 1 ? 'grid-cols-2' : 'grid-cols-1') +
        (!portrait && events.length === 1 ? ' max-w-[760px]' : '')}
      >
        {events.map(({ event, state }) => {
          const isNow = state === 'now';
          const accentClass = isNow
            ? light && !floating ? 'bg-[#2e6556]/15 text-[#245746]' : 'bg-[#72d6ae]/20 text-[#c4ffe1]'
            : soon
              ? light && !floating ? 'bg-[#ae4536]/15 text-[#972f23]' : 'bg-[#c9874a]/20 text-[#ffd5a1]'
              : light && !floating ? 'bg-black/10 text-[#52534e]' : 'bg-white/15 text-white/85';

          return (
            <div
              key={state}
              data-meeting-state={state}
              className={`min-w-0 ${floating
                ? 'rounded-2xl border border-white/20 bg-black/80 px-5 py-4 shadow-xl'
                : 'rounded-xl px-3 py-2'}`}
            >
              <div className="flex min-w-0 items-center justify-between gap-3">
                <span className={'inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-[15px] font-black uppercase tracking-[0.1em] ' + accentClass}>
                  <CalendarClock aria-hidden="true" size={19} />
                  {isNow ? 'Now' : 'Later'}
                </span>
                <time
                  data-screensaver-meeting-time
                  dateTime={isNow ? event.end : event.start}
                  className="shrink-0 text-[18px] font-bold tabular-nums opacity-90"
                >
                  {isNow ? 'Until ' : 'At '}{formatClockTime(isNow ? event.end : event.start)}
                </time>
              </div>
              <p
                data-screensaver-meeting-title
                className="mt-2 line-clamp-2 min-w-0 break-words text-[24px] font-extrabold leading-[1.17] tracking-tight"
                title={event.summary}
              >
                {event.summary}
              </p>
              {!isNow && soon && (
                <p className={'mt-1 text-[16px] font-bold ' + (light && !floating ? 'text-[#972f23]' : 'text-[#ffd5a1]')}>
                  Starting {countdownTo(event.start, now)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
