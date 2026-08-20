"use client";

import { useSyncExternalStore } from "react";
import type { Lang } from "@prisma/client";

/**
 * The charts' own words.
 *
 * Both charts do the right structural thing — role="img" with a composed
 * aria-label — but every string in them was hardcoded Japanese, and they render
 * on /m/me, which is the worker-facing multilingual screen. A Vietnamese worker
 * got a translated page containing a chart whose entire non-visual description,
 * and half its visible legend, was Japanese.
 *
 * The strings live here rather than in src/lib/i18n.ts because these two
 * components are the only things that say them, and because the console renders
 * the same charts on /admin/workers/[id], where the surrounding page has no
 * translator at all. Japanese stays the fallback dictionary, as i18n.ts does.
 *
 * Language is resolved in this order:
 *
 *   1. an explicit `lang` prop, for a server component that already holds the
 *      session (no flash, correct in the first paint);
 *   2. otherwise <html lang>, which the root layout now sets from the session.
 *
 * (2) is read through useSyncExternalStore so the server snapshot is a plain
 * "ja" and hydration stays quiet, and so a language change re-renders the chart:
 * the worker app lets someone switch language on the device mid-session.
 */

export type ChartDict = {
  /** Joins the clauses of an aria-label. Japanese uses its own comma. */
  sep: string;
  you: string;
  middleHalf: string;
  median: string;
  farmRange: string;
  from: string;
  trend: string;
  days: (n: number) => string;
  latest: string;
  highest: string;
  lowest: string;
  noRecord: string;
};

const ja: ChartDict = {
  sep: "、",
  you: "あなた",
  middleHalf: "まんなかの半分",
  median: "みんなの真ん中",
  farmRange: "農場の範囲",
  from: "から",
  trend: "作業効率の推移",
  days: (n) => `${n}日分`,
  latest: "最新",
  highest: "最高",
  lowest: "最低",
  noRecord: "記録なし",
};

const en: ChartDict = {
  sep: ", ",
  you: "You",
  middleHalf: "Middle half",
  median: "Farm median",
  farmRange: "Farm range",
  from: "to",
  trend: "Work rate trend",
  days: (n) => `${n} days`,
  latest: "Latest",
  highest: "Highest",
  lowest: "Lowest",
  noRecord: "No records",
};

const vi: ChartDict = {
  sep: ", ",
  you: "Bạn",
  middleHalf: "Nửa giữa",
  median: "Trung vị nông trại",
  farmRange: "Phạm vi nông trại",
  from: "đến",
  trend: "Xu hướng năng suất",
  days: (n) => `${n} ngày`,
  latest: "Mới nhất",
  highest: "Cao nhất",
  lowest: "Thấp nhất",
  noRecord: "Chưa có ghi nhận",
};

const id: ChartDict = {
  sep: ", ",
  you: "Anda",
  middleHalf: "Setengah tengah",
  median: "Median kebun",
  farmRange: "Rentang kebun",
  from: "sampai",
  trend: "Tren produktivitas",
  days: (n) => `${n} hari`,
  latest: "Terbaru",
  highest: "Tertinggi",
  lowest: "Terendah",
  noRecord: "Belum ada catatan",
};

const zh: ChartDict = {
  sep: "、",
  you: "你",
  middleHalf: "中间一半",
  median: "农场中位数",
  farmRange: "农场范围",
  from: "到",
  trend: "效率趋势",
  days: (n) => `${n}天`,
  latest: "最新",
  highest: "最高",
  lowest: "最低",
  noRecord: "暂无记录",
};

const DICTS: Record<Lang, ChartDict> = { JA: ja, EN: en, VI: vi, ID: id, ZH: zh };

/** BCP 47 tag (as it appears on <html lang>) → the Prisma enum. */
function fromTag(tag: string): Lang {
  const base = tag.toLowerCase().split("-")[0];
  switch (base) {
    case "en":
      return "EN";
    case "vi":
      return "VI";
    case "id":
      return "ID";
    case "zh":
      return "ZH";
    default:
      return "JA";
  }
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  return () => observer.disconnect();
}

const getSnapshot = () => document.documentElement.lang || "ja";
const getServerSnapshot = () => "ja";

/** The dictionary for an explicitly passed language, else for the document's. */
export function useChartDict(explicit?: Lang): ChartDict {
  const tag = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return DICTS[explicit ?? fromTag(tag)] ?? ja;
}
