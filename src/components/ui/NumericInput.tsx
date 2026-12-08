"use client";

import React, { useEffect, useRef, useState } from "react";

export interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: number | null | undefined;
  onValueChange: (val: number) => void;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  allowNegative?: boolean;
}

/**
 * Mobile-friendly numeric input that allows clearing the field while typing
 * without forcing 0 or 1 back on every keystroke, then normalizes on blur.
 */
export function NumericInput({
  value,
  onValueChange,
  min,
  max,
  allowDecimal = false,
  allowNegative = false,
  onBlur,
  onFocus,
  className = "",
  ...rest
}: NumericInputProps) {
  const [text, setText] = useState<string>(() =>
    value === null || value === undefined || Number.isNaN(value) ? "" : String(value)
  );
  const focusedRef = useRef(false);

  useEffect(() => {
    if (focusedRef.current) return;
    const next = value === null || value === undefined || Number.isNaN(value) ? "" : String(value);
    setText(next);
  }, [value]);

  const pattern = allowDecimal
    ? allowNegative
      ? /^-?\d*\.?\d*$/
      : /^\d*\.?\d*$/
    : allowNegative
      ? /^-?\d*$/
      : /^\d*$/;

  const clamp = (n: number) => {
    let out = n;
    if (typeof min === "number" && out < min) out = min;
    if (typeof max === "number" && out > max) out = max;
    return out;
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      value={text}
      onFocus={(e) => {
        focusedRef.current = true;
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (!pattern.test(raw)) return;
        setText(raw);
        if (raw === "" || raw === "-" || raw === "." || raw === "-.") return;
        const parsed = allowDecimal ? parseFloat(raw) : parseInt(raw, 10);
        if (Number.isFinite(parsed)) {
          onValueChange(parsed);
        }
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        const parsed = allowDecimal ? parseFloat(text) : parseInt(text, 10);
        const fallback = typeof min === "number" ? min : 0;
        const finalVal = Number.isFinite(parsed) ? clamp(parsed) : fallback;
        setText(String(finalVal));
        onValueChange(finalVal);
        onBlur?.(e);
      }}
      className={className}
    />
  );
}
