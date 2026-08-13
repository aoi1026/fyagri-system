"use client";

/**
 * Numeric keypad. The worker app never opens the OS keyboard: it is small,
 * it covers half the screen, it switches layouts unpredictably across locales,
 * and it is genuinely hard to use with wet or gloved hands. Every number in
 * this app — employee code, PIN, harvest quantity — is entered here instead.
 */

type Props = {
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
  allowDecimal?: boolean;
  className?: string;
};

export function Keypad({ value, onChange, maxLength = 8, allowDecimal = false, className }: Props) {
  const push = (ch: string) => {
    if (ch === "." ) {
      if (!allowDecimal || value.includes(".")) return;
      onChange((value === "" ? "0" : value) + ".");
      return;
    }
    if (value.replace(".", "").length >= maxLength) return;
    // Avoid "007" — leading zeros are meaningless here and look like an error.
    if (value === "0" && ch !== ".") {
      onChange(ch);
      return;
    }
    onChange(value + ch);
  };

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div className={`grid grid-cols-3 gap-2 ${className ?? ""}`}>
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className="keypad-key"
          onClick={() => push(k)}
          aria-label={k}
        >
          {k}
        </button>
      ))}

      <button
        type="button"
        className="keypad-key text-xl"
        onClick={() => onChange("")}
        aria-label="すべて消す"
      >
        AC
      </button>

      <button type="button" className="keypad-key" onClick={() => push("0")} aria-label="0">
        0
      </button>

      {allowDecimal ? (
        <button type="button" className="keypad-key" onClick={() => push(".")} aria-label="小数点">
          .
        </button>
      ) : (
        <button
          type="button"
          className="keypad-key text-2xl"
          onClick={() => onChange(value.slice(0, -1))}
          aria-label="ひとつ消す"
        >
          ⌫
        </button>
      )}

      {allowDecimal && (
        <button
          type="button"
          className="keypad-key col-span-3 text-2xl"
          onClick={() => onChange(value.slice(0, -1))}
          aria-label="ひとつ消す"
        >
          ⌫
        </button>
      )}
    </div>
  );
}
