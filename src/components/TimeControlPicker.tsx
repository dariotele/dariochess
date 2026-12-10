"use client";

import { useState } from "react";
import { tcCategory, tcLabel, type TimeControl } from "@/lib/chess-utils";

export const PRESETS: { group: string; items: TimeControl[] }[] = [
  { group: "Bullet", items: [{ base: 60, inc: 0 }, { base: 60, inc: 1 }, { base: 120, inc: 1 }] },
  { group: "Blitz", items: [{ base: 180, inc: 0 }, { base: 180, inc: 2 }, { base: 300, inc: 0 }] },
  { group: "Rapid", items: [{ base: 600, inc: 0 }, { base: 900, inc: 10 }, { base: 1500, inc: 10 }] },
  { group: "Classical", items: [{ base: 1800, inc: 0 }, { base: 3600, inc: 0 }] },
];

export function TimeControlPicker({
  value,
  onChange,
  allowUnlimited = false,
}: {
  value: TimeControl | null;
  onChange: (tc: TimeControl | null) => void;
  allowUnlimited?: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const [min, setMin] = useState("7");
  const [inc, setInc] = useState("3");

  const same = (a: TimeControl | null, b: TimeControl) => !!a && a.base === b.base && a.inc === b.inc;

  const applyCustom = (m: string, i: string) => {
    const mm = Math.max(0.25, Math.min(180, parseFloat(m) || 0.25));
    const ii = Math.max(0, Math.min(180, Math.floor(parseFloat(i) || 0)));
    onChange({ base: Math.round(mm * 60), inc: ii });
  };

  return (
    <div className="space-y-3">
      {PRESETS.map((g) => (
        <div key={g.group}>
          <div className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">{g.group}</div>
          <div className="flex flex-wrap gap-2">
            {g.items.map((tc) => (
              <button
                key={tcLabel(tc)}
                type="button"
                onClick={() => {
                  setCustom(false);
                  onChange(tc);
                }}
                className={`btn !min-h-10 !px-4 ${same(value, tc) && !custom ? "btn-primary" : "btn-secondary"}`}
              >
                {tcLabel(tc)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`btn !min-h-10 ${custom ? "btn-primary" : "btn-secondary"}`}
          onClick={() => {
            setCustom(true);
            applyCustom(min, inc);
          }}
        >
          Custom
        </button>
        {allowUnlimited && (
          <button
            type="button"
            className={`btn !min-h-10 ${value === null ? "btn-primary" : "btn-secondary"}`}
            onClick={() => {
              setCustom(false);
              onChange(null);
            }}
          >
            Unlimited
          </button>
        )}
      </div>
      {custom && (
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">
            Minutes
            <input className="input mt-1" type="number" min={0.25} max={180} step={0.25} value={min} onChange={(e) => { setMin(e.target.value); applyCustom(e.target.value, inc); }} />
          </label>
          <label className="text-sm font-semibold">
            Increment (sec)
            <input className="input mt-1" type="number" min={0} max={180} value={inc} onChange={(e) => { setInc(e.target.value); applyCustom(min, e.target.value); }} />
          </label>
        </div>
      )}
      <p className="text-sm text-muted">
        {value ? (
          <>
            Selected: <b className="text-fg">{tcLabel(value)}</b> · {tcCategory(value)}
          </>
        ) : (
          "No clock — play at your own pace."
        )}
      </p>
    </div>
  );
}
