"use client";

import { useEffect, useRef, useState } from "react";

/**
 * QR reader with a two-tier strategy.
 *
 * Tier 1 is the native `BarcodeDetector`, which is hardware-accelerated and
 * costs almost nothing on the low-end Androids common on farms. Tier 2 is a
 * WebAssembly decode via @zxing/browser, loaded lazily *only* when the native
 * API is missing — which is the case on iOS Safari, where a large share of
 * these phones live. Loading ZXing eagerly would cost every Android user a
 * ~300 KB download they never need.
 *
 * Both tiers share one camera stream and one teardown path, because a camera
 * left running is the fastest way to drain a phone a worker needs all shift.
 */

type Props = {
  onDetect: (text: string) => void;
  paused?: boolean;
};

type State = "idle" | "starting" | "scanning" | "denied" | "unavailable";

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => {
      detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
    };
  }
}

export function QrScanner({ onDetect, paused = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<State>("idle");

  // Keep the callback in a ref so re-renders never restart the camera.
  const onDetectRef = useRef(onDetect);
  onDetectRef.current = onDetect;

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    let zxingControls: { stop: () => void } | null = null;
    // One hit ends the scan — without this guard a QR sitting in frame fires
    // dozens of times before the parent navigates away.
    let fired = false;

    const emit = (text: string) => {
      if (fired || pausedRef.current) return;
      fired = true;
      navigator.vibrate?.(60);
      onDetectRef.current(text);
    };

    (async () => {
      setState("starting");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          audio: false,
        });
      } catch (err) {
        if (stopped) return;
        const name = err instanceof DOMException ? err.name : "";
        setState(name === "NotAllowedError" ? "denied" : "unavailable");
        return;
      }
      if (stopped || !videoRef.current) return;

      const video = videoRef.current;
      video.srcObject = stream;
      video.setAttribute("playsinline", "true"); // iOS: don't go fullscreen
      await video.play().catch(() => {});
      if (stopped) return;
      setState("scanning");

      if (window.BarcodeDetector) {
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        const tick = async () => {
          if (stopped) return;
          if (!pausedRef.current && ctx && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);
            try {
              const hits = await detector.detect(canvas);
              if (hits[0]?.rawValue) emit(hits[0].rawValue);
            } catch {
              // transient decode failures are normal between frames
            }
          }
          raf = requestAnimationFrame(() => void tick());
        };
        void tick();
        return;
      }

      // iOS Safari and older Android — pull in the WASM decoder on demand.
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        if (stopped) return;
        const reader = new BrowserQRCodeReader();
        zxingControls = await reader.decodeFromVideoElement(video, (result) => {
          if (result) emit(result.getText());
        });
      } catch {
        if (!stopped) setState("unavailable");
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      zxingControls?.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div
      className="relative overflow-hidden rounded-3xl border border-line bg-black shadow-raised"
      style={{ aspectRatio: "3 / 4" }}
    >
      <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />

      {/* Aiming frame — a target to point at reads better than an instruction. */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="relative h-3/5 w-4/5">
          {["top-0 left-0 border-t-8 border-l-8 rounded-tl-2xl",
            "top-0 right-0 border-t-8 border-r-8 rounded-tr-2xl",
            "bottom-0 left-0 border-b-8 border-l-8 rounded-bl-2xl",
            "bottom-0 right-0 border-b-8 border-r-8 rounded-br-2xl"].map((c) => (
            <span key={c} className={`absolute h-12 w-12 border-white/90 ${c}`} />
          ))}
        </div>
      </div>

      {state !== "scanning" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/75 p-6 text-center text-white">
          {state === "starting" && (
            <>
              <span className="text-5xl" aria-hidden>📷</span>
              <p className="text-lg font-bold">カメラを起動しています…</p>
            </>
          )}
          {state === "denied" && (
            <>
              <span className="text-5xl" aria-hidden>🚫</span>
              <p className="text-lg font-bold">カメラの使用を許可してください</p>
              <p className="text-sm opacity-80">
                Please allow camera access in your browser settings
              </p>
            </>
          )}
          {state === "unavailable" && (
            <>
              <span className="text-5xl" aria-hidden>⚠️</span>
              <p className="text-lg font-bold">カメラが使えません</p>
              <p className="text-sm opacity-80">下の「手で選ぶ」からハウスを選んでください</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
