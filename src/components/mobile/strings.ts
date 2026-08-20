import type { Lang } from "@prisma/client";

/**
 * Field-app strings that are not (yet) in src/lib/i18n.
 *
 * 26 of the 60 workers on this farm read a language other than Japanese, and
 * the screens that were still hardcoding Japanese literals — the camera error
 * on /m/scan, the quality categories, "栽培ロットなし", the peer-comparison
 * heading — are precisely the screens where a worker who cannot read the text
 * has no way to recover. They now come from here.
 *
 * Why a second dictionary instead of src/lib/i18n: the values below are not all
 * pure UI labels. The quality categories, the weather chips and the PPE chips
 * are PERSISTED — `category`, `weather` and `ppe` are written to the database as
 * strings, and the admin console (Japanese-only, by design) reads them back. So
 * the Japanese literal stays the stored value and the table below only supplies
 * what the worker sees. Keeping that value/label pair in one place is what stops
 * a future translation from silently changing the contents of a spray record.
 *
 * Japanese is the source of truth; every other locale is a Partial and any
 * missing key falls back to Japanese, exactly like src/lib/i18n.
 */

const ja = {
  /** Shown while getUserMedia is still resolving. */
  cameraStarting: "カメラを起動しています…",
  /** The escape hatch, named on the camera-failure overlay. */
  useManualInstead: "「手で選ぶ」からハウスを選んでください",
  /** House with no GROWING/HARVESTING lot attached. */
  noLot: "栽培ロットなし",
  /** Heading over the anonymous peer band on /m/me. */
  peerPosition: "みんなの中での位置",
  /** Session started without a lot — harvest cannot be attributed. */
  pickLotFirst: "栽培ロットが決まっていません",
  pickLotAction: "ハウスの画面でロットをえらぶ",
  /** Pre-harvest interval banner on the material sheet. */
  preHarvestDays: "収穫前日数",
  /** Unit for the pre-harvest interval. */
  days: "日",
  /** Multiplier suffix on the 希釈倍率 read-out. */
  dilutionUnit: "倍",
} as const;

export type LocalKey = keyof typeof ja;
type Dict = Partial<Record<LocalKey, string>>;

const en: Dict = {
  cameraStarting: "Starting the camera…",
  useManualInstead: "Choose the greenhouse with “Choose manually”",
  noLot: "No planting lot",
  peerPosition: "Where you sit among everyone",
  pickLotFirst: "No planting lot selected",
  pickLotAction: "Pick a lot on the greenhouse screen",
  preHarvestDays: "Pre-harvest interval",
  days: "days",
  dilutionUnit: "x",
};

const vi: Dict = {
  cameraStarting: "Đang khởi động camera…",
  useManualInstead: "Hãy chọn nhà kính bằng “Chọn thủ công”",
  noLot: "Không có lô trồng",
  peerPosition: "Vị trí của bạn trong nhóm",
  pickLotFirst: "Chưa chọn lô trồng",
  pickLotAction: "Chọn lô ở màn hình nhà kính",
  preHarvestDays: "Thời gian cách ly",
  days: "ngày",
  dilutionUnit: "lần",
};

const id: Dict = {
  cameraStarting: "Menyalakan kamera…",
  useManualInstead: "Pilih rumah kaca lewat “Pilih manual”",
  noLot: "Tidak ada lot tanam",
  peerPosition: "Posisi Anda di antara semua",
  pickLotFirst: "Lot tanam belum dipilih",
  pickLotAction: "Pilih lot di layar rumah kaca",
  preHarvestDays: "Masa tunggu panen",
  days: "hari",
  dilutionUnit: "kali",
};

const zh: Dict = {
  cameraStarting: "正在启动相机…",
  useManualInstead: "请用「手动选择」选择大棚",
  noLot: "没有种植批次",
  peerPosition: "在大家中的位置",
  pickLotFirst: "尚未选择种植批次",
  pickLotAction: "在大棚页面选择批次",
  preHarvestDays: "安全间隔期",
  days: "天",
  dilutionUnit: "倍",
};

const LOCAL: Record<Lang, Dict> = { JA: ja, EN: en, VI: vi, ID: id, ZH: zh };

/** Translator for the strings above. Same fallback rule as makeT. */
export function makeLocalT(lang: Lang): (key: LocalKey) => string {
  const dict = LOCAL[lang] ?? {};
  return (key) => dict[key] ?? ja[key];
}

/* -------------------------------------------------------------------------
   Persisted vocabularies.

   The `value` is what goes in the database and what the Japanese-only admin
   console renders. `label(lang)` is only ever shown to the worker. Never swap
   the two: changing a value rewrites the meaning of every past record.
   ---------------------------------------------------------------------- */

type Vocab = { value: string; icon?: string; labels: Partial<Record<Lang, string>> };

/** Quality issue categories. Stored value stays Japanese. */
export const QUALITY_CATEGORIES: Vocab[] = [
  { value: "虫害", icon: "🐛", labels: { EN: "Pests", VI: "Sâu hại", ID: "Hama", ZH: "虫害" } },
  { value: "病害", icon: "🍂", labels: { EN: "Disease", VI: "Bệnh", ID: "Penyakit", ZH: "病害" } },
  { value: "変色", icon: "🎨", labels: { EN: "Discoloured", VI: "Đổi màu", ID: "Perubahan warna", ZH: "变色" } },
  { value: "異物", icon: "⚠️", labels: { EN: "Foreign object", VI: "Vật lạ", ID: "Benda asing", ZH: "异物" } },
  {
    value: "規格外",
    icon: "📏",
    labels: { EN: "Off-spec size", VI: "Không đạt quy cách", ID: "Di luar standar", ZH: "规格外" },
  },
  { value: "その他", icon: "❓", labels: { EN: "Other", VI: "Khác", ID: "Lainnya", ZH: "其他" } },
];

/** Application weather. The stored value keeps its emoji + kanji form. */
export const WEATHER: Vocab[] = [
  { value: "☀️ 晴", labels: { EN: "☀️ Clear", VI: "☀️ Nắng", ID: "☀️ Cerah", ZH: "☀️ 晴" } },
  { value: "☁️ 曇", labels: { EN: "☁️ Cloudy", VI: "☁️ Nhiều mây", ID: "☁️ Berawan", ZH: "☁️ 阴" } },
  { value: "🌧 雨", labels: { EN: "🌧 Rain", VI: "🌧 Mưa", ID: "🌧 Hujan", ZH: "🌧 雨" } },
  { value: "💨 風", labels: { EN: "💨 Windy", VI: "💨 Gió", ID: "💨 Berangin", ZH: "💨 风" } },
];

/** Protective equipment worn during the application. */
export const PPE: Vocab[] = [
  { value: "マスク", labels: { EN: "Mask", VI: "Khẩu trang", ID: "Masker", ZH: "口罩" } },
  { value: "手袋", labels: { EN: "Gloves", VI: "Găng tay", ID: "Sarung tangan", ZH: "手套" } },
  { value: "防護服", labels: { EN: "Coverall", VI: "Quần áo bảo hộ", ID: "Baju pelindung", ZH: "防护服" } },
  { value: "ゴーグル", labels: { EN: "Goggles", VI: "Kính bảo hộ", ID: "Kacamata", ZH: "护目镜" } },
  { value: "長靴", labels: { EN: "Boots", VI: "Ủng", ID: "Sepatu bot", ZH: "长靴" } },
];

/**
 * "3日" in Japanese and Chinese, "3 days" everywhere else. Latin scripts need
 * the space; CJK reads as a typo with one.
 */
export function withUnit(value: number | string, unit: string, lang: Lang): string {
  return lang === "JA" || lang === "ZH" ? `${value}${unit}` : `${value} ${unit}`;
}

/** The worker-facing label for a persisted vocabulary entry. */
export function vocabLabel(v: Vocab, lang: Lang): string {
  return v.labels[lang] ?? v.value;
}

/* -------------------------------------------------------------------------
   Tab-bar labels.

   The three-up nav gives each label ~107px at 320px and ~115px at 360px. The
   Vietnamese and Indonesian forms of 今日の作業 need ~121px and were rendering
   as "Công việc hôm…" — on the tab a lost worker taps to get back to a known
   state. These short forms are for the visible label only; the full string from
   src/lib/i18n stays as the control's accessible name.
   ---------------------------------------------------------------------- */
const NAV_SHORT: Partial<Record<Lang, Partial<Record<"todaysWork" | "scan" | "myPage", string>>>> = {
  EN: { todaysWork: "Today", scan: "Scan", myPage: "My page" },
  VI: { todaysWork: "Hôm nay", scan: "Quét QR", myPage: "Của tôi" },
  ID: { todaysWork: "Hari ini", scan: "Pindai", myPage: "Saya" },
  ZH: { todaysWork: "今天", scan: "扫码", myPage: "我的" },
};

export function navShortLabel(
  key: "todaysWork" | "scan" | "myPage",
  lang: Lang,
  full: string,
): string {
  return NAV_SHORT[lang]?.[key] ?? full;
}
