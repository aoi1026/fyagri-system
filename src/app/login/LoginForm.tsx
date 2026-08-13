"use client";

import { useActionState, useState } from "react";
import { Keypad } from "@/components/Keypad";
import { ALL_LANGS, LANG_FLAG, LANG_LABEL, makeT } from "@/lib/i18n";
import type { Lang } from "@prisma/client";
import { loginAction, type LoginState } from "./actions";

/**
 * Two-step login: employee code, then PIN. Splitting the steps keeps exactly one
 * number on screen at a time, which matters when the person entering it may not
 * read the labels. The language picker sits on step 1 so a worker can switch
 * before reading anything — their profile language is applied after login.
 */

/** Short native names. The full label (LANG_LABEL) stays the accessible name;
 *  the tile only has ~56px of width, and a truncated "Bahasa Indone…" is worse
 *  than a clean native word under a flag the worker recognises instantly. */
const LANG_SHORT: Record<Lang, string> = {
  JA: "日本語",
  EN: "English",
  VI: "Việt",
  ID: "Bahasa",
  ZH: "中文",
};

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
  // box, so four cells stay chunky and eight still fit a 360px phone.
  const cell = tight ? "h-14 min-w-0 max-w-9 flex-1" : "h-16 min-w-0 max-w-11 flex-1";

  return (
    <output
      aria-live="polite"
      className={`keypad-display gap-2 tracking-normal ${invalid ? "border-berry-500" : ""}`}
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
 *  who cannot parse either step label. */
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
              className={`text-xs font-bold ${current ? "text-brand-800" : "text-muted"}`}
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
    <form action={formAction} className="flex w-full max-w-sm flex-col gap-6">
      <input type="hidden" name="employeeCode" value={code} />
      <input type="hidden" name="pin" value={pin} />
      <input type="hidden" name="next" value={next} />

      <Progress step={step} labels={[t("employeeCode"), t("pin")]} />

      {/* Keyed so the whole step fades in on its own — a confident hand-off
          rather than two fields swapping in place. */}
      <div key={step} className="flex animate-fade-in flex-col gap-6">
        {step === "code" ? (
          <>
            <div>
              <span className="label-field flex items-center gap-2">
                <span aria-hidden="true">🌐</span>
                {t("selectLanguage")}
              </span>
              <div className="grid grid-cols-5 gap-2">
                {ALL_LANGS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLang(l)}
                    aria-pressed={lang === l}
                    aria-label={LANG_LABEL[l]}
                    className={`flex min-h-16 select-none touch-manipulation flex-col items-center justify-center gap-0.5 rounded-input border-2 px-1 transition duration-150 ease-out active:scale-95 ${
                      lang === l
                        ? "border-brand-700 bg-brand-600 text-white shadow-raised"
                        : "border-line-strong bg-white text-muted hover:bg-earth-50"
                    }`}
                  >
                    <span aria-hidden="true" className="text-2xl leading-none">
                      {LANG_FLAG[l]}
                    </span>
                    <span aria-hidden="true" className="w-full truncate text-center text-xs font-bold">
                      {LANG_SHORT[l]}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="divider" />

            <div className="flex flex-col gap-4">
              <span className="label-field mb-0 text-center">{t("employeeCode")}</span>
              <Readout value={code} maxLength={6} />
              <Keypad value={code} onChange={setCode} maxLength={6} />
            </div>

            <button
              type="button"
              className="btn-primary"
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
                entered against a code the worker can no longer see. */}
            <div className="flex items-center justify-between gap-4 rounded-card border border-line bg-white px-4 py-3 shadow-raised">
              <span className="text-sm font-bold text-muted">{t("employeeCode")}</span>
              <span className="num text-2xl font-black">{code}</span>
            </div>

            <div className="flex flex-col gap-4">
              <span className="label-field mb-0 text-center">{t("pin")}</span>
              <Readout value={pin} masked maxLength={8} invalid={showError} />
              <Keypad value={pin} onChange={onPinChange} maxLength={8} />
            </div>

            {showError && (
              <p
                role="alert"
                className="flex animate-fade-in items-center gap-3 rounded-card border border-berry-200 bg-berry-50 px-4 py-3 text-sm font-bold text-berry-700"
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  ⚠️
                </span>
                {t("loginFailed")}
              </p>
            )}

            <button type="submit" className="btn-primary" disabled={pin.length < 3 || pending}>
              {pending ? t("loading") : t("login")}
            </button>

            <button
              type="button"
              className="btn-sub"
              onClick={() => {
                setStep("code");
                setPin("");
              }}
            >
              <span aria-hidden="true">←</span>
              {t("back")}
            </button>
          </>
        )}
      </div>
    </form>
  );
}
