"use client";

import { useActionState, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { Keypad } from "@/components/Keypad";
import { ALL_LANGS, LANG_FLAG, LANG_LABEL, makeT } from "@/lib/i18n";
import type { Lang } from "@prisma/client";
import { loginAction, type LoginState } from "./actions";

/**
 * Two-step login: employee code, then PIN. Splitting the steps keeps exactly one
 * number on screen at a time, which matters when the person entering it may not
 * read the labels. The language control sits in the brand row, reachable on both
 * steps, so a worker can switch before reading anything — and again when a PIN
 * is rejected and the error message appears. Their profile language is applied
 * after login.
 *
 * WHY THE LAYOUT IS HEIGHT-DRIVEN. Width is never the constraint on this screen:
 * the column is capped at 24rem and the whole thing fits a 320px phone. Height
 * is. A read-out, four rows of keys and a 96px primary action are ~430px before
 * any chrome, so on a 320x568 phone the old fixed layout put the keypad at
 * y=587 — a worker at 6am had to scroll a full screen before they could type
 * anything. So the screen has three states, all keyed off viewport HEIGHT:
 *
 *   < 660px   the step labels and the company line drop out (the progress bars
 *             and the button still carry the step), and the keys ease down
 *             toward the 64px floor the design system sets for a field control.
 *   >= 660px  those labels come back; the keys grow back toward 72px.
 *   >= 880px  the brand row unfolds into the full centred lockup, as originally
 *             designed — 880 and not 844, so that an iPhone 14/15 Pro still
 *             gets the whole of step 2 on one screen.
 *
 * Everything between the tiers is interpolated with clamp(..svh..) rather than
 * snapped, so the layout breathes with the viewport instead of stepping.
 */

/* Phone held sideways: wide enough for two columns, too short for one. The
   keypad moves beside the read-out instead of below it, which is the difference
   between a login that fits a 844x390 screen and one that is three screens
   tall. The query is written out in full on every class because Tailwind only
   ever sees literal strings — a composed `${LAND}col-start-1` would compile to
   nothing at all. */
const LAND_WIDE = "[@media(min-width:560px)_and_(max-height:560px)]:max-w-2xl";
const LAND_GRID =
  "[@media(min-width:560px)_and_(max-height:560px)]:grid-cols-2 [@media(min-width:560px)_and_(max-height:560px)]:items-start";
const LAND_COL1 = "[@media(min-width:560px)_and_(max-height:560px)]:col-start-1";
const LAND_KEYPAD =
  "[@media(min-width:560px)_and_(max-height:560px)]:col-start-2 [@media(min-width:560px)_and_(max-height:560px)]:row-start-1 [@media(min-width:560px)_and_(max-height:560px)]:row-span-6";

/** Text that is worth its vertical cost only once the screen can spare it.
 *  660 and not 640: at exactly 640 these ~27px are the difference between step
 *  two fitting a 360x640 Android and not. */
const TEXT_WHEN_ROOM = "hidden [@media(min-height:660px)]:block";

/** The company line also needs horizontal room: in the compact brand row a
 *  320px phone leaves it ~104px, and "株式会社エフワイア…" is worse than no
 *  line at all. */
const COMPANY_WHEN_ROOM = "hidden [@media(min-width:360px)_and_(min-height:660px)]:block";

/** The rhythm of the column, tied to the viewport it has to fit inside. */
const COLUMN = "flex flex-col gap-[clamp(0.5rem,1.6svh,1.5rem)]";

/** Short native names. The full label (LANG_LABEL) stays the accessible name;
 *  the row only has ~56px of width, and a truncated "Bahasa Indone…" is worse
 *  than a clean native word under a flag the worker recognises instantly. */
const LANG_SHORT: Record<Lang, string> = {
  JA: "日本語",
  EN: "English",
  VI: "Việt",
  ID: "Bahasa",
  ZH: "中文",
};

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`h-4 w-4 text-muted transition duration-150 ease-out ${open ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/**
 * Language control. It used to be five tiles stacked above the keypad, which
 * cost ~96px of height on the one screen that has none to spare. Collapsed into
 * the brand row it costs nothing: the trigger carries the globe (the one
 * "language" affordance that needs no reading) plus the flag of the current
 * choice, and the panel it opens keeps the tiles at full size — 56px rows, flag
 * first, native name second.
 */
function LanguagePicker({
  lang,
  onPick,
  label,
  className,
}: {
  lang: Lang;
  onPick: (l: Lang) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className={`relative shrink-0 ${className ?? ""}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex min-h-11 select-none touch-manipulation items-center gap-1.5 rounded-input border-2 border-line-strong bg-white px-2.5 transition duration-150 ease-out hover:bg-earth-50 active:scale-95 active:bg-earth-100"
      >
        <span aria-hidden="true" className="text-base leading-none">
          🌐
        </span>
        <span aria-hidden="true" className="text-xl leading-none">
          {LANG_FLAG[lang]}
        </span>
        <span
          aria-hidden="true"
          className="hidden text-sm font-bold text-ink [@media(min-height:880px)]:inline"
        >
          {LANG_SHORT[lang]}
        </span>
        <span className="sr-only">
          {label}: {LANG_LABEL[lang]}
        </span>
        <ChevronIcon open={open} />
      </button>

      {open && (
        <>
          {/* Tap anywhere else to dismiss. Sits under the panel, over the page. */}
          <div className="fixed inset-0 z-20" aria-hidden="true" onClick={() => setOpen(false)} />
          <div
            role="group"
            aria-label={label}
            className="absolute right-0 top-[calc(100%+0.5rem)] z-30 flex w-56 flex-col gap-1 rounded-card border border-line bg-white p-2 shadow-overlay"
          >
            {ALL_LANGS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  onPick(l);
                  setOpen(false);
                }}
                aria-pressed={lang === l}
                aria-label={LANG_LABEL[l]}
                className={`flex min-h-14 select-none touch-manipulation items-center gap-3 rounded-input border-2 px-3 transition duration-150 ease-out active:scale-[0.98] ${
                  lang === l
                    ? "border-brand-700 bg-brand-600 text-white shadow-raised"
                    : "border-line-strong bg-white text-ink hover:bg-earth-50"
                }`}
              >
                <span aria-hidden="true" className="text-2xl leading-none">
                  {LANG_FLAG[l]}
                </span>
                <span aria-hidden="true" className="text-base font-bold">
                  {LANG_SHORT[l]}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The read-out. Digits land in their own cell so a worker can count what they
 * typed at arm's length without reading it, and the next empty cell carries a
 * caret — the same affordance as a bank card entry, which is the one numeric
 * form nearly everyone here has already used.
 */
function Readout({
  value,
  masked,
  maxLength,
  invalid,
}: {
  value: string;
  masked?: boolean;
  maxLength: number;
  invalid?: boolean;
}) {
  const typed = [...value];
  // Always show at least four cells so an untouched read-out still says
  // "numbers go here", and never more than the field actually accepts.
  const slots = Math.min(maxLength, Math.max(4, typed.length + 1));
  const tight = slots > 6;
  // Cells share the row width (flex-1) but never grow past a comfortable digit
  // box, so four cells stay chunky and eight still fit a 360px phone. Height
  // tracks the viewport for the same reason the keys do — on a short screen the
  // pixels are worth more to the keypad than to the read-out.
  const cell = tight
    ? "h-[clamp(2.75rem,6svh,3.5rem)] min-w-0 max-w-9 flex-1"
    : "h-[clamp(3rem,7svh,4rem)] min-w-0 max-w-11 flex-1";

  return (
    <output
      aria-live="polite"
      className={`keypad-display min-h-[clamp(3.5rem,8svh,5rem)] gap-2 tracking-normal ${
        invalid ? "border-berry-500" : ""
      }`}
    >
      {Array.from({ length: slots }, (_, i) => {
        const char = typed[i];
        const isNext = i === typed.length;

        if (char !== undefined) {
          return (
            <span
              key={i}
              className={`flex items-center justify-center rounded-input bg-brand-50 font-black tabular-nums text-ink ${cell} ${
                tight ? "text-2xl" : "text-3xl"
              }`}
            >
              {masked ? "●" : char}
            </span>
          );
        }

        return (
          <span
            key={i}
            className={`flex items-center justify-center rounded-input ${cell} ${
              isNext
                ? `border-2 bg-white ${invalid ? "border-berry-500" : "border-brand-600"}`
                : "bg-canvas"
            }`}
          >
            {isNext ? (
              <span
                className={`h-7 w-0.5 animate-pulse rounded-full ${invalid ? "bg-berry-500" : "bg-brand-600"}`}
              />
            ) : (
              <span className="h-1 w-4 rounded-full bg-line-strong" />
            )}
          </span>
        );
      })}
    </output>
  );
}

/** Two filled bars: language-free progress that survives being read by someone
 *  who cannot parse either step label — which is also what carries the step on a
 *  short screen, where the labels themselves are dropped for the keypad's sake. */
function Progress({ step, labels }: { step: "code" | "pin"; labels: [string, string] }) {
  return (
    <ol className="grid grid-cols-2 gap-2">
      {labels.map((label, i) => {
        const active = i === 0 ? true : step === "pin";
        const current = (i === 0 && step === "code") || (i === 1 && step === "pin");
        return (
          <li key={label} className="flex flex-col gap-2" aria-current={current ? "step" : undefined}>
            <span
              className={`h-1.5 rounded-full transition duration-150 ease-out ${
                active ? "bg-brand-600" : "bg-line-strong"
              }`}
            />
            <span
              className={`${TEXT_WHEN_ROOM} text-xs font-bold ${current ? "text-brand-800" : "text-muted"}`}
            >
              {i + 1}. {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const [lang, setLang] = useState<Lang>("JA");
  const [step, setStep] = useState<"code" | "pin">("code");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const t = makeT(lang);

  /* Error presentation, not error handling. A rejected PIN clears the read-out
     (otherwise the worker has to backspace four times before they can retry)
     and the message stays up only until they start typing again — an alert that
     lingers over a fresh, correct-looking entry reads as a second failure.
     Tracked off the pending transition because two identical failures produce
     an identical state object, so `state.error` alone cannot detect a retry. */
  const [prevPending, setPrevPending] = useState(pending);
  const [retyped, setRetyped] = useState(false);
  if (pending !== prevPending) {
    setPrevPending(pending);
    if (pending) {
      setRetyped(false);
    } else if (state.error) {
      setPin("");
    }
  }
  const showError = Boolean(state.error) && !retyped;

  const onPinChange = (v: string) => {
    setPin(v);
    setRetyped(true);
  };

  return (
    <div className={`${COLUMN} w-full max-w-sm ${LAND_WIDE}`}>
      {/* Brand + language. One row on a short screen, the full centred lockup
          once the viewport can afford it — where the language control takes the
          row above it, right-aligned. (It cannot simply float into the corner:
          on a 320px-wide phone the pill would sit on top of the mark.) */}
      <header className="flex items-center gap-3 [@media(min-height:880px)]:flex-col [@media(min-height:880px)]:gap-3 [@media(min-height:880px)]:text-center">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-line bg-white shadow-raised [@media(min-height:880px)]:h-16 [@media(min-height:880px)]:w-16 [@media(min-height:880px)]:rounded-3xl">
          <BrandMark
            size={52}
            priority
            className="h-8 w-8 [@media(min-height:880px)]:h-11 [@media(min-height:880px)]:w-11"
          />
        </div>
        <div className="min-w-0 flex-1 [@media(min-height:880px)]:flex-none">
          <h1 className="truncate text-xl font-black text-brand-800 [@media(min-height:880px)]:text-3xl">
            FY agri
            {/* Kept in the accessible name at every size; only drawn when the
                row is not competing with the keypad for pixels. */}
            <span className="sr-only [@media(min-height:880px)]:not-sr-only">{" 農場管理"}</span>
          </h1>
          <p className={`${COMPANY_WHEN_ROOM} mt-1 truncate text-sm font-semibold text-muted`}>
            株式会社エフワイアグリ
          </p>
        </div>
        <LanguagePicker
          lang={lang}
          onPick={setLang}
          label={t("selectLanguage")}
          className="ml-auto [@media(min-height:880px)]:order-first [@media(min-height:880px)]:-mb-1 [@media(min-height:880px)]:self-end"
        />
      </header>

      <form action={formAction} className={COLUMN}>
        <input type="hidden" name="employeeCode" value={code} />
        <input type="hidden" name="pin" value={pin} />
        <input type="hidden" name="next" value={next} />

        <Progress step={step} labels={[t("employeeCode"), t("pin")]} />

        {/* Keyed so the whole step fades in on its own — a confident hand-off
            rather than two fields swapping in place. One column stacked; two
            columns with the keypad on the right when the phone is sideways. */}
        <div
          key={step}
          className={`grid animate-fade-in gap-[clamp(0.5rem,1.6svh,1.5rem)] ${LAND_GRID}`}
        >
          {step === "code" ? (
            <>
              {/* No label above the read-out: the progress row directly above it
                  already names the step, and on this screen a duplicated label
                  costs 32px that the keypad needs on a 568px-tall phone. */}
              <div className={LAND_COL1}>
                <Readout value={code} maxLength={6} />
              </div>

              <Keypad value={code} onChange={setCode} maxLength={6} className={LAND_KEYPAD} />

              <button
                type="button"
                className={`btn-primary ${LAND_COL1}`}
                disabled={code.length < 3}
                onClick={() => setStep("pin")}
              >
                {t("next")}
                <span aria-hidden="true">→</span>
              </button>
            </>
          ) : (
            <>
              {/* What step 1 established, kept on screen so the PIN is never
                  entered against a code the worker can no longer see — and it
                  is also the way back. The old screen had this card plus a
                  separate 64px "back" button below the keypad saying the same
                  thing twice; merging them returns 73px to the fold and puts
                  the correction exactly where the worker looks to check the
                  number they are correcting. */}
              <button
                type="button"
                onClick={() => {
                  setStep("code");
                  setPin("");
                }}
                className={`btn-sub w-full justify-between gap-4 border-line bg-white py-3 shadow-raised ${LAND_COL1}`}
              >
                <span className="flex items-center gap-2 text-sm font-bold text-muted">
                  <span aria-hidden="true">←</span>
                  {t("employeeCode")}
                </span>
                <span className="num text-2xl font-black text-ink">{code}</span>
                <span className="sr-only">{t("back")}</span>
              </button>

              <div className={LAND_COL1}>
                <Readout value={pin} masked maxLength={8} invalid={showError} />
              </div>

              <Keypad value={pin} onChange={onPinChange} maxLength={8} className={LAND_KEYPAD} />

              {showError && (
                <p
                  role="alert"
                  className={`flex animate-fade-in items-center gap-3 rounded-card border border-berry-200 bg-berry-50 px-4 py-3 text-sm font-bold text-berry-700 ${LAND_COL1}`}
                >
                  <span aria-hidden="true" className="text-xl leading-none">
                    ⚠️
                  </span>
                  {t("loginFailed")}
                </p>
              )}

              <button
                type="submit"
                className={`btn-primary ${LAND_COL1}`}
                disabled={pin.length < 3 || pending}
              >
                {pending ? t("loading") : t("login")}
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
