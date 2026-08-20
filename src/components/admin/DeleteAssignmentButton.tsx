"use client";

import { useState } from "react";

/**
 * Two-step delete for a work assignment.
 *
 * The plan table renders 42 of these on a normal day, each immediately beside
 * a status badge in a 52px row, and the previous control was a 40x27px button
 * wired straight to a server action — no confirmation anywhere in the console.
 * On the tablet this screen is most likely to be used on, that is a silent
 * destruction path: one mis-tap while scrolling the roster removes somebody's
 * assignment with nothing to notice and no undo.
 *
 * So the first tap only arms it. The armed state is deliberately wordy and
 * berry-filled — at that point it is the only thing in the row that looks like
 * a decision — and キャンセル is the same size as 削除する, because a
 * confirmation with a hard-to-hit escape is not a confirmation.
 */
export function DeleteAssignmentButton({ label }: { label: string }) {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        aria-label={`${label} の配員を削除`}
        // 44px under a thumb, the console's standard 36px under a mouse.
        className="btn-admin-quiet w-full text-berry-700 pointer-coarse:min-h-11 hover:bg-berry-50 hover:text-berry-700 md:w-auto"
      >
        削除
      </button>
    );
  }

  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="text-xs font-bold text-berry-700">削除しますか？</span>
      <button
        type="submit"
        aria-label={`${label} の配員を削除する`}
        className="btn-admin-primary bg-berry-600 pointer-coarse:min-h-11 hover:bg-berry-700"
      >
        削除する
      </button>
      <button type="button" onClick={() => setArmed(false)} className="btn-admin pointer-coarse:min-h-11">
        キャンセル
      </button>
    </span>
  );
}
