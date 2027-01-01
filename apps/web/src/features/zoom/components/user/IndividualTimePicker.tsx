import { useState } from 'react';
import { INDIVIDUAL_BOOKING_TEXT } from '../../content/bookingLabels';
import { groupIndividualTimeSlots, type DayPart } from '../../utils/individualTimeSlots';
import type { IndividualAvailabilityCandidate } from '../../zoom.types';

interface IndividualTimePickerProps {
  slots: readonly IndividualAvailabilityCandidate[]
  value: string
  onSelect: (scheduledAt: string) => void
}

/** One part of the day at a time: every free start fits on the screen without side scrolling. */
export function IndividualTimePicker({ slots, value, onSelect }: IndividualTimePickerProps) {
  const [chosenPart, setChosenPart] = useState<DayPart | null>(null);
  const parts = groupIndividualTimeSlots(slots).filter((item) => item.rows.length > 0);
  const active = parts.find((item) => item.part === chosenPart)
    ?? parts.find((item) => item.rows.some((row) => row.kind === 'hour' && row.slots.some((slot) => slot.scheduledAt === value)))
    ?? parts.find((item) => item.freeCount > 0)
    ?? parts[0];
  if (!active) return null;

  return (
    <div className="space-y-3">
      <div role="group" aria-label={INDIVIDUAL_BOOKING_TEXT.dayPartLabel} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {parts.map((item) => (
          <button
            key={item.part}
            type="button"
            aria-pressed={item.part === active.part}
            onClick={() => setChosenPart(item.part)}
            className={`min-h-11 rounded-lg px-2 text-xs font-semibold transition-colors ${item.part === active.part ? 'bg-sky-500/20 text-sky-50' : 'text-white/60'}`}
          >
            {INDIVIDUAL_BOOKING_TEXT.dayParts[item.part]}
            <span className="ml-1 font-normal text-white/50">{item.freeCount}</span>
          </button>
        ))}
      </div>
      <div className="space-y-2" aria-label="Доступний час">
        {active.rows.map((row) => row.kind === 'busy' ? (
          <div key={`busy-${row.at}`} className="rounded-xl border border-dashed border-white/15 bg-white/[0.03] px-3 py-2 text-white/50">
            <p className="flex items-center justify-between gap-3 text-sm font-semibold">
              <span>{row.from}–{row.to}</span>
              <span className="text-xs font-medium">{INDIVIDUAL_BOOKING_TEXT.busy}</span>
            </p>
            {row.lastStartBefore && <p className="mt-0.5 text-xs">{INDIVIDUAL_BOOKING_TEXT.lastStartBefore(row.lastStartBefore)}</p>}
          </div>
        ) : (
          <div key={`hour-${row.at}`} className="grid grid-cols-4 gap-2">
            {row.slots.map((slot) => {
              const selected = slot.scheduledAt === value;
              return (
                <button
                  key={slot.scheduledAt}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${slot.time}–${slot.endTime}`}
                  style={{ gridColumnStart: slot.column }}
                  onClick={() => onSelect(slot.scheduledAt)}
                  className={`h-11 rounded-xl border text-sm font-semibold transition-colors ${selected ? 'border-sky-200 bg-sky-500/30 text-white' : 'border-sky-300/25 bg-sky-500/10 text-sky-100 hover:bg-sky-500/20'}`}
                >
                  {slot.time}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="text-xs text-white/50">{INDIVIDUAL_BOOKING_TEXT.fullHourHint}</p>
    </div>
  );
}
