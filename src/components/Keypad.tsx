"use client";

/**
 * Numeric keypad. The worker app never opens the OS keyboard: it is small,
 * it covers half the screen, it switches layouts unpredictably across locales,
 * and it is genuinely hard to use with wet or gloved hands. Every number in
 * this app — employee code, PIN, harvest quantity — is entered here instead.
 *
 * Visual hierarchy of the three key kinds, in order of how safe they are:
 *   digits — white, the loudest keys, they are what you came here to press;
 *   ⌫      — white like a digit but carrying an icon: correcting one digit is
 *            a normal, frequent, harmless act and must not feel like a retreat;
 *   AC     — recessed onto an earth tint: it throws away everything typed, so
 *            it is deliberately the quietest key on the pad. It stays earth,
 *            never berry — berry is reserved for destroying saved records.
 * The pad renders identically on the login page and inside a bottom sheet:
 * every key is white-on-strong-border, which holds on both canvas and sheet.
 *
 * SIZE. A key is a key, not a slab. The pad is capped at 24rem and centred, so
 * a wide container (a bottom sheet on a phone held sideways is 844px across)
 * cannot stretch a 72px-tall key to 255px wide — at that width the digits are
 * further apart than a thumb can span, which defeats the whole reason the keys
 * are 72px in the first place. Height is fluid rather than fixed for the same
 * reason in the other axis: see the note on KEY.
 */

type Props = {
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
  allowDecimal?: boolean;
  className?: string;
};

/* Shared per-key styling. The component class carries the 72px target, the
   border and the press scale; these utilities add the "physical" part — the
   key sits on a shadow and drops flat under the finger. `touch-manipulation`
   removes the 300ms double-tap-zoom wait on the KEYS ONLY, so pinch-zoom on
   the page is untouched (older workers rely on it).

   The min-height override is the one concession to short viewports: four rows
   of 72px keys plus a read-out plus a 96px action do not fit on a 568px-tall
   phone or on any phone held sideways, and a keypad you have to scroll to is
   worse than a slightly shorter one. It never goes below 4rem — the 64px floor
   the design system sets for any field control — and it is back at the full
   72px by the time the viewport is ~850px tall, which is every modern phone
   held upright. svh (not dvh) so the keys do not resize as the browser
   toolbar slides away mid-entry. */
const KEY =
  "keypad-key min-h-[clamp(4rem,8.5svh,4.5rem)] select-none touch-manipulation shadow-raised active:shadow-none";

/** A tap that produced a value change should be felt as well as seen — 8ms is a
 *  tick, not a buzz. No-op on iOS and on devices with haptics disabled. */
function tick() {
  navigator.vibrate?.(8);
}

function BackspaceIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9L2.6 12.6a1 1 0 0 1 0-1.2L9 5Z" />
      <path d="m13 10 4 4m0-4-4 4" />
    </svg>
  );
}

export function Keypad({ value, onChange, maxLength = 8, allowDecimal = false, className }: Props) {
  const push = (ch: string) => {
    tick();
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

  const backspace = () => {
    tick();
    onChange(value.slice(0, -1));
  };

  const clear = () => {
    tick();
    onChange("");
  };

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div
      role="group"
      aria-label="テンキー"
      className={`mx-auto grid w-full max-w-sm grid-cols-3 gap-2 ${className ?? ""}`}
    >
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className={KEY}
          onClick={() => push(k)}
          aria-label={k}
        >
          {k}
        </button>
      ))}

      {/* Quietest key on the pad: tinted, so a thumb reaching for 0 does not
          land on "throw everything away" by mistake. */}
      <button
        type="button"
        className={`${KEY} border-earth-300 bg-earth-100 text-2xl tracking-wide text-earth-800 hover:bg-earth-200 active:bg-earth-300`}
        onClick={clear}
        aria-label="すべて消す"
      >
        AC
      </button>

      <button type="button" className={KEY} onClick={() => push("0")} aria-label="0">
        0
      </button>

      {allowDecimal ? (
        <button type="button" className={KEY} onClick={() => push(".")} aria-label="小数点">
          .
        </button>
      ) : (
        <button
          type="button"
          className={`${KEY} text-earth-700`}
          onClick={backspace}
          aria-label="ひとつ消す"
        >
          <BackspaceIcon />
        </button>
      )}

      {/* With a decimal point in the bottom row there is no cell left for the
          backspace, so it takes the full width below — which also makes the
          most-used correction the easiest target on the pad. */}
      {allowDecimal && (
        <button
          type="button"
          className={`${KEY} col-span-3 text-earth-700`}
          onClick={backspace}
          aria-label="ひとつ消す"
        >
          <BackspaceIcon />
        </button>
      )}
    </div>
  );
}
