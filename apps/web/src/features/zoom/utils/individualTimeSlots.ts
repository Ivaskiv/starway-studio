import type { IndividualAvailabilityCandidate } from '../zoom.types';
import { formatIndividualTime } from './userPanelPresentation';

const SESSION_MS = 60 * 60 * 1000;

export type DayPart = 'morning' | 'day' | 'evening';

export type TimeRow =
  | { kind: 'hour'; at: number; slots: Array<{ scheduledAt: string; time: string; endTime: string; column: number }> }
  | { kind: 'busy'; at: number; from: string; to: string; lastStartBefore: string | null };

export interface DayPartSlots {
  part: DayPart;
  freeCount: number;
  rows: TimeRow[];
}

const label = (value: number) => formatIndividualTime(new Date(value).toISOString());

function partOf(value: number): DayPart {
  const hour = Number(label(value).slice(0, 2));
  return hour < 12 ? 'morning' : hour < 17 ? 'day' : 'evening';
}

/** Occupied time as whole sessions: overlapping and back-to-back ones become a single interval. */
function mergeBusy(slots: readonly IndividualAvailabilityCandidate[]): Array<{ from: number; to: number }> {
  const intervals = slots
    .filter((slot) => !slot.available && slot.busyFrom && slot.busyTo)
    .map((slot) => ({ from: Date.parse(slot.busyFrom!), to: Date.parse(slot.busyTo!) }))
    .sort((left, right) => left.from - right.from);
  const merged: Array<{ from: number; to: number }> = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval.from <= last.to) last.to = Math.max(last.to, interval.to);
    else merged.push({ ...interval });
  }
  return merged;
}

/**
 * Only starts with a full free hour are offered; every booking is one card with its real time.
 * One row is one hour, so a quarter always stays in its own column.
 */
export function groupIndividualTimeSlots(
  slots: readonly IndividualAvailabilityCandidate[],
  now = Date.now(),
): DayPartSlots[] {
  const free = slots
    .filter((slot) => slot.available && Date.parse(slot.scheduledAt) > now)
    .map((slot) => Date.parse(slot.scheduledAt))
    .sort((left, right) => left - right);
  const quarter = 15 * 60 * 1000;
  const closedStarts = new Set(slots.filter((slot) => !slot.available).map((slot) => Date.parse(slot.scheduledAt)));

  return (['morning', 'day', 'evening'] as const).map((part) => {
    const rows = new Map<string, TimeRow>();
    const starts = free.filter((value) => partOf(value) === part);
    for (const value of starts) {
      const time = label(value);
      const key = `hour-${time.slice(0, 2)}`;
      const row = rows.get(key) ?? { kind: 'hour' as const, at: value, slots: [] };
      if (row.kind === 'hour') {
        row.slots.push({
          scheduledAt: new Date(value).toISOString(), time, endTime: label(value + SESSION_MS),
          column: Math.floor(Number(time.slice(3, 5)) / 15) + 1,
        });
      }
      rows.set(key, row);
    }
    for (const { from, to } of mergeBusy(slots)) {
      if (partOf(from) !== part || to <= now) continue;
      const lastStart = free.filter((value) => value < from).pop();
      rows.set(`busy-${from}`, {
        kind: 'busy', at: from, from: label(from), to: label(to),
        lastStartBefore: lastStart !== undefined && closedStarts.has(from - quarter) ? label(lastStart) : null,
      });
    }
    return { part, freeCount: starts.length, rows: [...rows.values()].sort((left, right) => left.at - right.at) };
  });
}
