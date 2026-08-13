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
export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const [lang, setLang] = useState<Lang>("JA");
  const [step, setStep] = useState<"code" | "pin">("code");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const t = makeT(lang);

  return (
    <form action={formAction} className="flex w-full max-w-sm flex-col gap-5">
      <input type="hidden" name="employeeCode" value={code} />
      <input type="hidden" name="pin" value={pin} />
      <input type="hidden" name="next" value={next} />

      {step === "code" ? (
        <>
          <div className="flex flex-wrap justify-center gap-2">
            {ALL_LANGS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`rounded-full border-2 px-3 py-2 text-sm font-bold transition ${
                  lang === l
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-earth-200 bg-white text-muted"
                }`}
              >
                {LANG_FLAG[l]} {LANG_LABEL[l]}
              </button>
            ))}
          </div>

          <div>
            <label className="label-field text-center">{t("employeeCode")}</label>
            <div
              className="mb-4 flex h-20 items-center justify-center rounded-2xl border-2 border-earth-200 bg-white text-4xl font-black tracking-[0.3em] tabular-nums"
              aria-live="polite"
            >
              {code || <span className="text-earth-200">— — — —</span>}
            </div>
            <Keypad value={code} onChange={setCode} maxLength={6} />
          </div>

          <button
            type="button"
            className="btn-primary"
            disabled={code.length < 3}
            onClick={() => setStep("pin")}
          >
            {t("next")} →
          </button>
        </>
      ) : (
        <>
          <div className="text-center">
            <div className="text-sm font-bold text-muted">{t("employeeCode")}</div>
            <div className="text-2xl font-black tabular-nums">{code}</div>
          </div>

          <div>
            <label className="label-field text-center">{t("pin")}</label>
            <div
              className="mb-4 flex h-20 items-center justify-center rounded-2xl border-2 border-earth-200 bg-white text-5xl tracking-[0.4em]"
              aria-live="polite"
            >
              {pin ? "●".repeat(pin.length) : <span className="text-earth-200">● ● ● ●</span>}
            </div>
            <Keypad value={pin} onChange={setPin} maxLength={8} />
          </div>

          {state.error && (
            <p role="alert" className="rounded-xl bg-berry-500/10 p-3 text-center font-bold text-berry-600">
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
            ← {t("back")}
          </button>
        </>
      )}
    </form>
  );
}
