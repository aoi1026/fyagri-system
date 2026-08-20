/**
 * Demo seed for FY agri.
 *
 * Generates a farm shaped like the real brief: ~300 greenhouses across 6
 * blocks, 60 workers, 大葉 and いちご as the primary crops, and 60 days of
 * history.
 *
 * Two things are deliberate:
 *
 *  1. **Everything is deterministic.** A seeded PRNG (no Math.random) means the
 *     same database every run, so screenshots, demos and any future tests are
 *     reproducible.
 *
 *  2. **Workers have persistent skill levels and drift.** Random-uniform data
 *     would produce a flat distribution and make the productivity screens look
 *     like they work when they don't. Real farms have a spread of experienced
 *     and new pickers, and individuals improve over weeks — the seed models
 *     both, so the distribution bands and 前月比 trends show something true.
 */

import { PrismaClient, type Lang, type EmploymentType, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

// --- deterministic PRNG (mulberry32) ---------------------------------------
let _state = 20260813;
function rnd(): number {
  _state |= 0;
  _state = (_state + 0x6d2b79f5) | 0;
  let t = Math.imul(_state ^ (_state >>> 15), 1 | _state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rint = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
const rfloat = (min: number, max: number) => rnd() * (max - min) + min;
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
/** Roughly-normal deviate via central limit — avoids the uniform-data giveaway. */
const gauss = (mean: number, sd: number) =>
  mean + ((rnd() + rnd() + rnd() + rnd() + rnd() + rnd() - 3) / 3) * sd;

/**
 * The JST calendar date of an instant, as the UTC-midnight Date that Prisma
 * stores in a @db.Date column — i.e. exactly what lib/date.ts workDate() does.
 *
 * Using the UTC date here instead was a real bug: between 00:00 and 09:00 JST
 * the UTC date is still *yesterday*, so a seed run in that window generated no
 * rows for the day the application considers today, and every "本日" figure on
 * the dashboard read zero until 09:00.
 */
const jstDate = (d: Date) => {
  const jst = new Date(d.getTime() + 9 * 3600_000);
  return new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()));
};
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

// JST is UTC+9 with no DST, so a JST wall-clock instant is a fixed offset.
const jstAt = (day: Date, hour: number, minute = 0) =>
  new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour - 9, minute));

const HISTORY_DAYS = 60;
const TODAY = jstDate(new Date());

async function main() {
  console.log("🌱 Seeding FY agri demo data…");

  // Idempotent: wipe in FK-safe order so `npm run db:seed` can be re-run.
  await db.$transaction([
    db.auditLog.deleteMany(),
    db.photo.deleteMany(),
    db.qualityIssue.deleteMany(),
    db.inventoryCount.deleteMany(),
    db.materialUsage.deleteMany(),
    db.harvestRecord.deleteMany(),
    db.workSession.deleteMany(),
    db.workAssignment.deleteMany(),
    db.cultivationLot.deleteMany(),
    db.house.deleteMany(),
    db.block.deleteMany(),
    db.cropVariety.deleteMany(),
    db.crop.deleteMany(),
    db.material.deleteMany(),
    db.taskType.deleteMany(),
    db.worker.deleteMany(),
    db.farm.deleteMany(),
  ]);

  // --- farms ---------------------------------------------------------------
  const fukuoka = await db.farm.create({
    data: { code: "FKO", name: "福岡農場", address: "福岡県" },
  });
  const oita = await db.farm.create({
    data: { code: "OIT", name: "大分農場", address: "大分県" },
  });

  // --- crops ---------------------------------------------------------------
  // 大葉 is counted in 束 and いちご in kg — the reason the schema carries both a
  // native unit and a kg factor. A 束 of 大葉 is ~10 leaves ≈ 20 g.
  const ooba = await db.crop.create({
    data: {
      code: "OOBA", name: "大葉", nameEn: "Shiso",
      primaryUnit: "BUNCH", unitToKg: 0.02, standardRatePerHour: 170, color: "#16a34a",
    },
  });
  const ichigo = await db.crop.create({
    data: {
      code: "ICHIGO", name: "いちご", nameEn: "Strawberry",
      primaryUnit: "KG", unitToKg: 1, standardRatePerHour: 7.5, color: "#e11d48",
    },
  });
  const babyleaf = await db.crop.create({
    data: {
      code: "BABY", name: "ベビーリーフ", nameEn: "Baby leaf",
      primaryUnit: "KG", unitToKg: 1, standardRatePerHour: 11, color: "#65a30d",
    },
  });
  const asparagus = await db.crop.create({
    data: {
      code: "ASPA", name: "アスパラ", nameEn: "Asparagus",
      primaryUnit: "KG", unitToKg: 1, standardRatePerHour: 5.5, color: "#0891b2",
    },
  });
  const spinach = await db.crop.create({
    data: {
      code: "SPIN", name: "ほうれん草", nameEn: "Spinach",
      primaryUnit: "KG", unitToKg: 1, standardRatePerHour: 9, color: "#15803d",
    },
  });

  await db.cropVariety.createMany({
    data: [
      { cropId: ooba.id, code: "AOJISO", name: "青じそ" },
      { cropId: ichigo.id, code: "AMAOU", name: "あまおう" },
      { cropId: ichigo.id, code: "BENIHOPPE", name: "紅ほっぺ" },
      { cropId: asparagus.id, code: "WELCOME", name: "ウェルカム" },
    ],
  });
  const varieties = await db.cropVariety.findMany();
  const amaou = varieties.find((v) => v.code === "AMAOU")!;
  const aojiso = varieties.find((v) => v.code === "AOJISO")!;

  // 大葉 and いちご dominate, matching the brief's stated focus.
  const CROP_MIX = [
    { crop: ooba, variety: aojiso, weight: 38 },
    { crop: ichigo, variety: amaou, weight: 30 },
    { crop: babyleaf, variety: null, weight: 14 },
    { crop: asparagus, variety: null, weight: 10 },
    { crop: spinach, variety: null, weight: 8 },
  ];
  const cropPool = CROP_MIX.flatMap((c) => Array<typeof c>(c.weight).fill(c));

  // --- task types ----------------------------------------------------------
  const TASKS = [
    { code: "HARVEST_OOBA", name: "大葉収穫", nameEn: "Shiso harvest", nameVi: "Thu hoạch tía tô", nameId: "Panen shiso", nameZh: "紫苏收获", category: "HARVEST", icon: "🌿", color: "#16a34a", requiresHarvest: true, standardMinutes: 120 },
    { code: "HARVEST_ICHIGO", name: "いちご収穫", nameEn: "Strawberry harvest", nameVi: "Thu hoạch dâu", nameId: "Panen stroberi", nameZh: "草莓收获", category: "HARVEST", icon: "🍓", color: "#e11d48", requiresHarvest: true, standardMinutes: 180 },
    { code: "HARVEST_GEN", name: "収穫（その他）", nameEn: "Harvest", nameVi: "Thu hoạch", nameId: "Panen", nameZh: "收获", category: "HARVEST", icon: "🧺", color: "#65a30d", requiresHarvest: true, standardMinutes: 120 },
    { code: "PLANTING", name: "定植", nameEn: "Planting", nameVi: "Trồng cây", nameId: "Penanaman", nameZh: "定植", category: "PLANTING", icon: "🌱", color: "#22c55e", standardMinutes: 240 },
    { code: "PINCHING", name: "摘芯・整枝", nameEn: "Pinching", nameVi: "Tỉa ngọn", nameId: "Pemangkasan", nameZh: "摘心整枝", category: "MAINTENANCE", icon: "✂️", color: "#8a7355", standardMinutes: 90 },
    { code: "WEEDING", name: "除草", nameEn: "Weeding", nameVi: "Làm cỏ", nameId: "Penyiangan", nameZh: "除草", category: "MAINTENANCE", icon: "🌾", color: "#a16207", standardMinutes: 120 },
    { code: "SPRAY", name: "防除", nameEn: "Pest control", nameVi: "Phun thuốc", nameId: "Penyemprotan", nameZh: "防治", category: "PEST_CONTROL", icon: "🧪", color: "#7c3aed", requiresMaterial: true, standardMinutes: 60 },
    { code: "FERTILIZE", name: "施肥・潅水", nameEn: "Fertilizing", nameVi: "Bón phân", nameId: "Pemupukan", nameZh: "施肥灌水", category: "FERTILIZING", icon: "🧂", color: "#0891b2", requiresMaterial: true, standardMinutes: 45 },
    { code: "SORTING", name: "調製・選別", nameEn: "Sorting", nameVi: "Phân loại", nameId: "Penyortiran", nameZh: "分选", category: "SORTING", icon: "📦", color: "#ca8a04", standardMinutes: 150 },
    { code: "SHIPPING", name: "出荷準備", nameEn: "Shipping", nameVi: "Chuẩn bị giao", nameId: "Pengiriman", nameZh: "出货准备", category: "SHIPPING", icon: "🚚", color: "#0284c7", standardMinutes: 90 },
    { code: "CLEANING", name: "片付け・清掃", nameEn: "Cleaning", nameVi: "Dọn dẹp", nameId: "Pembersihan", nameZh: "清扫", category: "CLEANING", icon: "🧹", color: "#5b6b62", standardMinutes: 60 },
  ] as const;

  await db.taskType.createMany({
    data: TASKS.map((t, i) => ({ ...t, category: t.category as never, sortOrder: i })),
  });
  const taskTypes = await db.taskType.findMany();
  const taskByCode = new Map(taskTypes.map((t) => [t.code, t]));
  const harvestTaskFor = (cropCode: string) =>
    cropCode === "OOBA" ? taskByCode.get("HARVEST_OOBA")!
      : cropCode === "ICHIGO" ? taskByCode.get("HARVEST_ICHIGO")!
      : taskByCode.get("HARVEST_GEN")!;

  // --- materials -----------------------------------------------------------
  await db.material.createMany({
    data: [
      { code: "PST-001", name: "アファーム乳剤", type: "PESTICIDE", maker: "シンジェンタ", unit: "L", registrationNo: "第21605号", activeIngredient: "エマメクチン安息香酸塩", preHarvestDays: 3, maxApplications: 4, standardDilution: 2000, stockQty: 24, unitCostJpy: 8600 },
      { code: "PST-002", name: "ダコニール1000", type: "PESTICIDE", maker: "エス・ディー・エス", unit: "L", registrationNo: "第18286号", activeIngredient: "TPN", preHarvestDays: 7, maxApplications: 3, standardDilution: 1000, stockQty: 18, unitCostJpy: 4200 },
      { code: "PST-003", name: "モスピラン水溶剤", type: "PESTICIDE", maker: "日本曹達", unit: "KG", registrationNo: "第20583号", activeIngredient: "アセタミプリド", preHarvestDays: 1, maxApplications: 3, standardDilution: 4000, stockQty: 6.5, unitCostJpy: 12800 },
      { code: "PST-004", name: "サンクリスタル乳剤", type: "PESTICIDE", maker: "アリスタ", unit: "L", registrationNo: "第21426号", activeIngredient: "脂肪酸グリセリド", preHarvestDays: 0, maxApplications: 8, standardDilution: 300, stockQty: 30, unitCostJpy: 5400 },
      { code: "FRT-001", name: "OKF-1（有機液肥）", type: "FERTILIZER", maker: "OATアグリオ", unit: "L", stockQty: 120, unitCostJpy: 2300 },
      { code: "FRT-002", name: "硫酸マグネシウム", type: "FERTILIZER", maker: "-", unit: "KG", stockQty: 200, unitCostJpy: 180 },
      { code: "FRT-003", name: "有機配合肥料 8-8-8", type: "FERTILIZER", maker: "JA", unit: "KG", stockQty: 850, unitCostJpy: 95 },
      { code: "CNS-001", name: "収穫コンテナ", type: "CONSUMABLE", unit: "PIECE", stockQty: 420, unitCostJpy: 1200 },
      { code: "PKG-001", name: "大葉出荷袋", type: "PACKAGING", unit: "PIECE", stockQty: 24000, unitCostJpy: 4 },
      { code: "PKG-002", name: "いちごパック 4P", type: "PACKAGING", unit: "PIECE", stockQty: 9800, unitCostJpy: 22 },
    ],
  });
  const materials = await db.material.findMany();
  const pesticides = materials.filter((m) => m.type === "PESTICIDE");
  const fertilizers = materials.filter((m) => m.type === "FERTILIZER");

  // --- workers -------------------------------------------------------------
  const JP_SURNAMES = ["田中", "佐藤", "鈴木", "高橋", "渡辺", "伊藤", "山本", "中村", "小林", "加藤", "吉田", "山田", "松本", "井上", "木村", "林", "斎藤", "清水", "山口", "森"];
  const JP_GIVEN = ["健一", "美咲", "翔太", "さゆり", "大輔", "由美", "拓也", "陽子", "浩二", "恵子", "隆", "愛", "誠", "京子", "亮"];
  const VI_NAMES = ["Nguyễn Văn An", "Trần Thị Hoa", "Lê Văn Minh", "Phạm Thị Lan", "Hoàng Văn Nam", "Vũ Thị Mai", "Đỗ Văn Hùng", "Bùi Thị Thu"];
  const ID_NAMES = ["Budi Santoso", "Siti Rahayu", "Agus Wijaya", "Dewi Lestari", "Eko Prasetyo", "Rina Wati"];
  const ZH_NAMES = ["王伟", "李娜", "张敏", "刘洋"];

  // All demo accounts share a PIN, so hash each distinct one once instead of 60×.
  const pinWorker = await bcrypt.hash("1234", 10);
  const pinManager = await bcrypt.hash("9999", 10);

  type WorkerSeed = {
    employeeCode: string; name: string; lang: Lang; role: Role;
    employment: EmploymentType; pinHash: string; hourlyCostJpy: number;
    farmId: string; hiredOn: Date;
    /** Not persisted — drives realistic generation below. */
    skill: number;
  };

  const workerSeeds: WorkerSeed[] = [];

  // 1001 管理者 / 1002 班長 are the demo login accounts.
  workerSeeds.push({
    employeeCode: "1001", name: "農場 管理者", lang: "JA", role: "ADMIN",
    employment: "FULL_TIME", pinHash: pinManager, hourlyCostJpy: 2400,
    farmId: fukuoka.id, hiredOn: new Date(Date.UTC(2018, 3, 1)), skill: 1,
  });
  workerSeeds.push({
    employeeCode: "1002", name: "山口 班長", lang: "JA", role: "MANAGER",
    employment: "FULL_TIME", pinHash: pinManager, hourlyCostJpy: 2000,
    farmId: fukuoka.id, hiredOn: new Date(Date.UTC(2019, 6, 1)), skill: 1.1,
  });

  // Names must be distinct: two identical rows in the productivity table are
  // indistinguishable to a manager even though the employee codes differ.
  // Resample on collision rather than bolting an index onto the end, which
  // produced absurdities like "松本 隆 30".
  const usedNames = new Set<string>();
  const unique = (gen: () => string): string => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const candidate = gen();
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
    }
    // Pools exhausted — fall back to a natural Japanese disambiguation.
    let n = 2;
    let candidate = `${gen()}（${n}）`;
    while (usedNames.has(candidate)) candidate = `${gen()}（${++n}）`;
    usedNames.add(candidate);
    return candidate;
  };

  for (let i = 0; i < 58; i++) {
    const code = String(1010 + i);
    const r = rnd();
    let lang: Lang = "JA";
    let name: string;
    let employment: EmploymentType = "FULL_TIME";

    // Roughly the workforce mix the brief implies: a Japanese core plus a
    // substantial cohort of 技能実習生 / 特定技能 workers.
    if (r < 0.5) {
      name = unique(() => `${pick(JP_SURNAMES)} ${pick(JP_GIVEN)}`);
      employment = rnd() < 0.45 ? "PART_TIME" : "FULL_TIME";
    } else if (r < 0.78) {
      name = unique(() => pick(VI_NAMES));
      lang = "VI";
      employment = rnd() < 0.6 ? "TECHNICAL_INTERN" : "SPECIFIED_SKILLED";
    } else if (r < 0.9) {
      name = unique(() => pick(ID_NAMES));
      lang = "ID";
      employment = "TECHNICAL_INTERN";
    } else if (r < 0.96) {
      name = unique(() => pick(ZH_NAMES));
      lang = "ZH";
      employment = "SPECIFIED_SKILLED";
    } else {
      name = unique(() => `${pick(JP_SURNAMES)} ${pick(JP_GIVEN)}`);
      lang = "EN";
      employment = "TEMPORARY";
    }

    const monthsIn = rint(1, 60);
    workerSeeds.push({
      employeeCode: code,
      name,
      lang,
      role: i < 4 ? "LEADER" : "WORKER",
      employment,
      pinHash: pinWorker,
      hourlyCostJpy: employment === "PART_TIME" ? rint(1000, 1200) : rint(1150, 1650),
      farmId: rnd() < 0.75 ? fukuoka.id : oita.id,
      hiredOn: addDays(TODAY, -monthsIn * 30),
      // Experience raises the mean and shrinks the spread — new hires are both
      // slower and more erratic, which is what the distribution band should show.
      skill: Math.max(0.45, Math.min(1.45, gauss(0.7 + Math.min(monthsIn, 36) / 60, 0.16))),
    });
  }

  await db.worker.createMany({
    data: workerSeeds.map(({ skill: _skill, ...w }) => w),
  });
  const workers = await db.worker.findMany({ orderBy: { employeeCode: "asc" } });
  const skillByCode = new Map(workerSeeds.map((w) => [w.employeeCode, w.skill]));
  const fieldWorkers = workers.filter((w) => w.role === "WORKER" || w.role === "LEADER");

  // --- blocks & houses -----------------------------------------------------
  const BLOCKS = [
    { code: "A", name: "Aブロック（第1圃場）", farmId: fukuoka.id, houses: 56 },
    { code: "B", name: "Bブロック（第2圃場）", farmId: fukuoka.id, houses: 52 },
    { code: "C", name: "Cブロック（第3圃場）", farmId: fukuoka.id, houses: 48 },
    { code: "D", name: "Dブロック（東圃場）", farmId: fukuoka.id, houses: 54 },
    { code: "E", name: "Eブロック（大分1）", farmId: oita.id, houses: 46 },
    { code: "F", name: "Fブロック（大分2）", farmId: oita.id, houses: 44 },
  ];

  let houseOrder = 0;
  const lotSeeds: {
    lotCode: string; houseId: string; cropId: string; varietyId: string | null;
    status: "GROWING" | "HARVESTING"; plantedOn: Date; plantCount: number;
    cropCode: string; unitToKg: number; stdRate: number;
  }[] = [];

  for (const [bi, b] of BLOCKS.entries()) {
    const block = await db.block.create({
      data: { farmId: b.farmId, code: b.code, name: b.name, sortOrder: bi },
    });

    const houseData = Array.from({ length: b.houses }, (_, i) => ({
      blockId: block.id,
      code: `${b.code}-${String(i + 1).padStart(3, "0")}`,
      name: `${b.code}棟${i + 1}号`,
      areaM2: Math.round(rfloat(280, 620)),
      bays: rint(4, 10),
      sortOrder: houseOrder++,
    }));
    await db.house.createMany({ data: houseData });

    const houses = await db.house.findMany({ where: { blockId: block.id } });
    for (const h of houses) {
      const mix = pick(cropPool);
      const plantedOn = addDays(TODAY, -rint(35, 150));
      // Most lots are far enough along to be harvesting; a few are still growing.
      const status = rnd() < 0.82 ? "HARVESTING" : "GROWING";
      lotSeeds.push({
        lotCode: `${TODAY.getUTCFullYear()}-${h.code}-${mix.crop.code}-01`,
        houseId: h.id,
        cropId: mix.crop.id,
        varietyId: mix.variety?.id ?? null,
        status,
        plantedOn,
        plantCount: rint(600, 3200),
        cropCode: mix.crop.code,
        unitToKg: mix.crop.unitToKg,
        stdRate: mix.crop.standardRatePerHour ?? 10,
      });
    }
  }

  await db.cultivationLot.createMany({
    data: lotSeeds.map((l) => ({
      lotCode: l.lotCode, houseId: l.houseId, cropId: l.cropId, varietyId: l.varietyId,
      status: l.status, plantedOn: l.plantedOn, plantCount: l.plantCount,
      expectedStartOn: addDays(l.plantedOn, 40),
      expectedEndOn: addDays(l.plantedOn, 210),
    })),
  });

  const lots = await db.cultivationLot.findMany({ include: { crop: true, house: true } });
  const harvestableLots = lots.filter((l) => l.status === "HARVESTING");
  console.log(`  ✓ ${lots.length} lots across ${lots.length} houses`);

  /**
   * Crop specialisation.
   *
   * Real pickers are not assigned round-robin across every crop on the farm —
   * 大葉 and いちご need different hands and different technique, and people
   * settle into one. Modelling that matters for the demo data to be honest:
   * spreading each worker uniformly over five crops leaves nobody with enough
   * consecutive days in any one of them, which makes per-crop trend lines
   * mostly gaps and the distribution bands far too thin to mean anything.
   *
   * Each worker gets a primary crop plus an occasional secondary.
   */
  const lotsByCrop = new Map<string, typeof harvestableLots>();
  for (const l of harvestableLots) {
    const arr = lotsByCrop.get(l.cropId) ?? [];
    arr.push(l);
    lotsByCrop.set(l.cropId, arr);
  }
  const cropIdsWithLots = [...lotsByCrop.keys()];

  const specialisation = new Map<string, string[]>();
  for (const w of fieldWorkers) {
    const primary = pick(cropIdsWithLots);
    const secondary = rnd() < 0.35 ? pick(cropIdsWithLots) : null;
    specialisation.set(w.id, secondary && secondary !== primary ? [primary, secondary] : [primary]);
  }

  /** A lot the worker plausibly works: usually their crop, occasionally cover. */
  const lotFor = (workerId: string) => {
    const crops = specialisation.get(workerId)!;
    // 12% of the time someone covers another crop — keeps the data from being
    // unnaturally clean while leaving the main signal intact.
    if (rnd() < 0.12) return pick(harvestableLots);
    const cropId = crops.length > 1 && rnd() < 0.3 ? crops[1] : crops[0];
    return pick(lotsByCrop.get(cropId) ?? harvestableLots);
  };

  // --- 60 days of operational history --------------------------------------
  type SessionRow = {
    clientUuid: string; workerId: string; houseId: string; lotId: string;
    taskTypeId: string; workDate: Date; startedAt: Date; endedAt: Date;
    durationMin: number; breakMin: number; status: "COMPLETED";
    source: "QR" | "MANUAL"; syncLagSec: number;
  };
  const sessions: SessionRow[] = [];
  const harvests: {
    clientUuid: string; workerId: string; houseId: string; lotId: string;
    workDate: Date; harvestedAt: Date; quantity: number; unit: never;
    quantityKg: number; grade: never; containers: number;
    /** The session that produced this row; resolved to an id after insert. */
    sessionUuid: string;
  }[] = [];
  const usages: Record<string, unknown>[] = [];
  const issues: Record<string, unknown>[] = [];

  let seq = 0;
  const uuid = (p: string) => `seed-${p}-${(seq++).toString(36).padStart(6, "0")}`;

  for (let dayOffset = HISTORY_DAYS; dayOffset >= 0; dayOffset--) {
    const day = addDays(TODAY, -dayOffset);
    const dow = day.getUTCDay();
    if (dow === 0) continue; // Sundays off

    // Gentle seasonal lift over the window, so 前月比 is not pure noise.
    const seasonal = 1 + (HISTORY_DAYS - dayOffset) / HISTORY_DAYS * 0.12;
    const crewSize = dow === 6 ? rint(18, 26) : rint(38, 50);
    const crew = [...fieldWorkers].sort(() => rnd() - 0.5).slice(0, crewSize);

    for (const w of crew) {
      const skill = skillByCode.get(w.employeeCode) ?? 1;
      // Individual improvement over the window — visible on the 推移 sparkline.
      const growth = 1 + ((HISTORY_DAYS - dayOffset) / HISTORY_DAYS) * (skill < 0.85 ? 0.18 : 0.05);
      const jobs = rint(1, 3);

      let clock = 8;
      for (let j = 0; j < jobs && clock < 16; j++) {
        const lot = lotFor(w.id);
        const doHarvest = rnd() < 0.72;
        const task = doHarvest
          ? harvestTaskFor(lot.crop.code)
          : pick([
              taskByCode.get("PINCHING")!, taskByCode.get("WEEDING")!,
              taskByCode.get("SORTING")!, taskByCode.get("SHIPPING")!,
              taskByCode.get("CLEANING")!, taskByCode.get("FERTILIZE")!,
            ]);

        const durationMin = Math.max(25, Math.round(gauss(doHarvest ? 145 : 95, 45)));
        const breakMin = rnd() < 0.25 ? 15 : 0;
        const startedAt = jstAt(day, Math.floor(clock), Math.round((clock % 1) * 60));
        const endedAt = new Date(startedAt.getTime() + (durationMin + breakMin) * 60_000);
        clock += (durationMin + breakMin) / 60 + 0.25;

        const sUuid = uuid("ws");
        sessions.push({
          clientUuid: sUuid,
          workerId: w.id, houseId: lot.houseId, lotId: lot.id, taskTypeId: task.id,
          workDate: day, startedAt, endedAt, durationMin, breakMin,
          status: "COMPLETED",
          source: rnd() < 0.88 ? "QR" : "MANUAL",
          // A minority of records sit offline for a long time — the dashboard's
          // "houses with bad signal" panel is driven by exactly this.
          syncLagSec: rnd() < 0.12 ? rint(1800, 14400) : rint(1, 90),
        });

        if (doHarvest) {
          const std = lot.crop.standardRatePerHour ?? 10;
          const rate = Math.max(std * 0.3, gauss(std * skill * growth * seasonal, std * 0.12));
          const qty = Math.max(1, Math.round((rate * (durationMin / 60)) * 10) / 10);
          const gradeRoll = rnd();
          const grade = gradeRoll < 0.76 ? "A" : gradeRoll < 0.93 ? "B" : gradeRoll < 0.985 ? "C" : "OUT";

          harvests.push({
            clientUuid: uuid("hv"),
            // The link the real app writes from the phone. Without it the 収穫
            // column on every worker's work log reads "—" forever, on the same
            // screen that reports their kg/h — the demo data must be coherent.
            sessionUuid: sUuid,
            workerId: w.id, houseId: lot.houseId, lotId: lot.id,
            workDate: day,
            harvestedAt: new Date(startedAt.getTime() + durationMin * 60_000 * 0.8),
            quantity: qty,
            unit: lot.crop.primaryUnit as never,
            quantityKg: Math.round(qty * lot.crop.unitToKg * 1000) / 1000,
            grade: grade as never,
            containers: Math.max(1, Math.round(qty / (lot.crop.code === "OOBA" ? 120 : 4))),
          });
        }
      }
    }

    // Spraying and fertilising — a handful of houses per day.
    for (let i = 0; i < rint(2, 6); i++) {
      const lot = pick(lots);
      const w = pick(fieldWorkers);
      const isPesticide = rnd() < 0.55;
      const mat = isPesticide ? pick(pesticides) : pick(fertilizers);
      const appliedAt = jstAt(day, rint(7, 16), rint(0, 59));
      usages.push({
        clientUuid: uuid("mu"),
        materialId: mat.id, workerId: w.id, houseId: lot.houseId, lotId: lot.id,
        taskTypeId: (isPesticide ? taskByCode.get("SPRAY") : taskByCode.get("FERTILIZE"))!.id,
        workDate: day, appliedAt,
        amount: Math.round(rfloat(0.5, 6) * 100) / 100,
        unit: mat.unit,
        dilution: mat.standardDilution,
        areaM2: lot.house.areaM2,
        weather: pick(["☀️ 晴", "☁️ 曇", "🌧 雨", "💨 風"]),
        ppe: isPesticide ? "マスク・手袋・防護服" : "手袋",
      });
    }

    // Quality issues — sparse, as they should be.
    if (rnd() < 0.35) {
      const lot = pick(lots);
      const cat = pick(["虫害", "病害", "変色", "異物", "規格外"]);
      const sev = rnd() < 0.15 ? "HIGH" : rnd() < 0.6 ? "MEDIUM" : "LOW";
      issues.push({
        clientUuid: uuid("qi"),
        houseId: lot.houseId, lotId: lot.id, reportedById: pick(fieldWorkers).id,
        workDate: day, occurredAt: jstAt(day, rint(8, 16)),
        category: cat, severity: sev as never,
        description: `${lot.house.code} の${lot.crop.name}で${cat}を確認。${pick(["数株に発生", "一部の畝で確認", "収穫時に発見", "広がりは限定的"])}。`,
        status: dayOffset > 14 ? "RESOLVED" : "OPEN",
        ...(dayOffset > 14 ? { resolution: "薬剤散布・除去対応済", resolvedAt: addDays(day, 2) } : {}),
      });
    }
  }

  // createMany in chunks — a single 20k-row insert blows past parameter limits.
  const chunk = async <T,>(rows: T[], fn: (batch: T[]) => Promise<unknown>, size = 2000) => {
    for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
  };

  await chunk(sessions, (b) => db.workSession.createMany({ data: b as never }));

  // createMany cannot return the generated ids, so read them back by the client
  // uuid the rows were seeded with and attach each harvest to its session.
  const sessionIdByUuid = new Map(
    (await db.workSession.findMany({ select: { id: true, clientUuid: true } })).map((s) => [
      s.clientUuid,
      s.id,
    ]),
  );
  const harvestRows = harvests.map(({ sessionUuid, ...h }) => ({
    ...h,
    workSessionId: sessionIdByUuid.get(sessionUuid) ?? null,
  }));
  await chunk(harvestRows, (b) => db.harvestRecord.createMany({ data: b as never }));
  await chunk(usages, (b) => db.materialUsage.createMany({ data: b as never }));
  await chunk(issues, (b) => db.qualityIssue.createMany({ data: b as never }));

  console.log(`  ✓ ${sessions.length} work sessions, ${harvests.length} harvest records`);
  console.log(`  ✓ ${usages.length} material applications, ${issues.length} quality issues`);

  // --- today's plan --------------------------------------------------------
  const planCrew = [...fieldWorkers].sort(() => rnd() - 0.5).slice(0, 44);
  const assignments = planCrew.flatMap((w, i) => {
    // Plan people onto the crop they actually work, same as a real 配員.
    const lot = lotFor(w.id);
    const task = harvestTaskFor(lot.crop.code);
    return [{
      workDate: TODAY, workerId: w.id, houseId: lot.houseId, lotId: lot.id,
      taskTypeId: task.id,
      plannedMinutes: rint(120, 300),
      plannedQuantity: Math.round((lot.crop.standardRatePerHour ?? 10) * 3),
      sortOrder: i,
    }];
  });
  // Dedupe on the model's unique key before inserting.
  const seen = new Set<string>();
  await db.workAssignment.createMany({
    data: assignments.filter((a) => {
      const k = `${a.workerId}:${a.houseId}:${a.taskTypeId}`;
      return seen.has(k) ? false : seen.add(k);
    }),
  });

  // --- last month's inventory count ----------------------------------------
  const lastMonth = new Date(Date.UTC(TODAY.getUTCFullYear(), TODAY.getUTCMonth() - 1, 1));
  const period = `${lastMonth.getUTCFullYear()}-${String(lastMonth.getUTCMonth() + 1).padStart(2, "0")}`;
  const admin = workers.find((w) => w.employeeCode === "1001")!;
  await db.inventoryCount.createMany({
    data: materials.slice(0, 7).map((m) => {
      const systemQty = m.stockQty;
      const countedQty = Math.max(0, Math.round((systemQty + gauss(-0.6, 2.2)) * 100) / 100);
      return {
        period, materialId: m.id, countedById: admin.id,
        systemQty, countedQty,
        diffQty: Math.round((countedQty - systemQty) * 100) / 100,
        unitCostJpy: m.unitCostJpy,
      };
    }),
  });

  console.log("\n✅ Seed complete.\n");
  console.log("   管理者ログイン : 社員番号 1001 / 暗証番号 9999");
  console.log("   班長ログイン   : 社員番号 1002 / 暗証番号 9999");
  console.log("   作業者ログイン : 社員番号 1010〜1067 / 暗証番号 1234\n");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
