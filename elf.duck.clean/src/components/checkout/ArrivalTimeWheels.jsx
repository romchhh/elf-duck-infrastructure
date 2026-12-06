import React, { useEffect, useMemo, useRef } from "react";
import { haptic } from "../../utils/haptics";

const ITEM_H = 44;

function WheelColumn({ values, value, ariaLabel, onChange }) {
  const listRef = useRef(null);
  const lockRef = useRef(false);
  const settleTimerRef = useRef(null);
  const index = Math.max(0, values.indexOf(value));

  useEffect(() => {
    const el = listRef.current;
    if (!el || lockRef.current) return;
    const top = index * ITEM_H;
    if (Math.abs(el.scrollTop - top) > 1) {
      el.scrollTop = top;
    }
  }, [index, values]);

  useEffect(
    () => () => {
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    },
    []
  );

  const settle = () => {
    const el = listRef.current;
    if (!el || !values.length) return;
    const next = Math.max(
      0,
      Math.min(values.length - 1, Math.round(el.scrollTop / ITEM_H))
    );
    el.scrollTop = next * ITEM_H;
    const nextVal = values[next];
    if (nextVal != null && nextVal !== value) {
      haptic.light();
      onChange(nextVal);
    }
    lockRef.current = false;
  };

  const scheduleSettle = () => {
    lockRef.current = true;
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(settle, 80);
  };

  return (
    <div className="arrivalWheelCol">
      <div className="arrivalWheelFade arrivalWheelFade--top" aria-hidden />
      <div className="arrivalWheelFade arrivalWheelFade--bottom" aria-hidden />
      <div className="arrivalWheelHighlight" aria-hidden />
      <div
        ref={listRef}
        className="arrivalWheelList"
        role="listbox"
        aria-label={ariaLabel}
        onScroll={scheduleSettle}
        onTouchEnd={settle}
        onMouseUp={settle}
      >
        <div className="arrivalWheelSpacer" aria-hidden />
        {values.map((v) => (
          <button
            key={v}
            type="button"
            role="option"
            aria-selected={v === value}
            className={`arrivalWheelItem ${v === value ? "is-active" : ""}`}
            onClick={() => {
              haptic.light();
              onChange(v);
            }}
          >
            {v}
          </button>
        ))}
        <div className="arrivalWheelSpacer" aria-hidden />
      </div>
    </div>
  );
}

export default function ArrivalTimeWheels({
  value,
  options,
  onChange,
  hourLabel,
  minuteLabel,
}) {
  const hours = useMemo(() => {
    const set = new Set();
    (options || []).forEach((slot) => {
      const hh = String(slot || "").slice(0, 2);
      if (/^\d{2}$/.test(hh)) set.add(hh);
    });
    return Array.from(set);
  }, [options]);

  const selectedHour = String(value || "").slice(0, 2);
  const selectedMinute = String(value || "").slice(3, 5);

  const minutes = useMemo(() => {
    const list = (options || [])
      .filter((slot) => String(slot).startsWith(`${selectedHour}:`))
      .map((slot) => String(slot).slice(3, 5));
    return Array.from(new Set(list));
  }, [options, selectedHour]);

  const safeHour = hours.includes(selectedHour)
    ? selectedHour
    : hours[0] || "00";
  const safeMinute = minutes.includes(selectedMinute)
    ? selectedMinute
    : minutes[0] || "00";

  useEffect(() => {
    if (!options?.length) return;
    const next = `${safeHour}:${safeMinute}`;
    if (options.includes(next) && next !== value) {
      onChange(next);
      return;
    }
    if (!options.includes(value)) {
      onChange(options[0]);
    }
  }, [options, safeHour, safeMinute, value, onChange]);

  if (!options?.length) return null;

  return (
    <div className="arrivalWheelWrap">
      <div className="arrivalWheelHead">
        <span>{hourLabel}</span>
        <span />
        <span>{minuteLabel}</span>
      </div>
      <div className="arrivalWheelBody">
        <WheelColumn
          values={hours}
          value={safeHour}
          ariaLabel={hourLabel}
          onChange={(hh) => {
            const mins = (options || [])
              .filter((slot) => String(slot).startsWith(`${hh}:`))
              .map((slot) => String(slot).slice(3, 5));
            const mm = mins.includes(safeMinute) ? safeMinute : mins[0] || "00";
            const next = `${hh}:${mm}`;
            if (options.includes(next)) onChange(next);
          }}
        />
        <span className="arrivalWheelColon" aria-hidden>
          :
        </span>
        <WheelColumn
          values={minutes}
          value={safeMinute}
          ariaLabel={minuteLabel}
          onChange={(mm) => {
            const next = `${safeHour}:${mm}`;
            if (options.includes(next)) onChange(next);
          }}
        />
      </div>
    </div>
  );
}
