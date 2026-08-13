import type { Lang } from "@prisma/client";

/**
 * The worker PWA is multilingual; the admin console stays Japanese-only.
 * That split is deliberate — field staff include 技能実習生 / 特定技能 workers who
 * read little Japanese, while managers are Japanese speakers. Translating the
 * admin console would double the maintenance surface for no field benefit.
 *
 * Japanese is the source of truth: every other locale is a Partial, and any
 * missing key falls back to Japanese rather than showing a raw key.
 */

const ja = {
  // --- common -------------------------------------------------------------
  appName: "FY agri 農場管理",
  save: "保存",
  cancel: "キャンセル",
  confirm: "確認",
  back: "もどる",
  next: "つぎへ",
  yes: "はい",
  no: "いいえ",
  close: "とじる",
  delete: "削除",
  loading: "読み込み中…",
  today: "今日",
  thisMonth: "今月",
  minutes: "分",
  hours: "時間",
  retry: "もう一度",

  // --- login --------------------------------------------------------------
  login: "ログイン",
  logout: "ログアウト",
  employeeCode: "社員番号",
  pin: "暗証番号",
  loginFailed: "社員番号または暗証番号がちがいます",
  selectLanguage: "言語をえらぶ",

  // --- home ---------------------------------------------------------------
  todaysWork: "今日の作業",
  noWorkToday: "今日の予定はありません",
  scanToStart: "QRを読み取って作業を開始",
  inProgress: "作業中",
  planned: "予定",
  done: "完了",
  myPage: "マイページ",
  greetingMorning: "おはようございます",
  greetingDay: "おつかれさまです",

  // --- scan ---------------------------------------------------------------
  scan: "QRを読み取る",
  scanHouseQr: "ハウスのQRコードを読み取ってください",
  cameraPermission: "カメラの使用を許可してください",
  cameraUnavailable: "カメラが使えません",
  selectManually: "手で選ぶ",
  scanning: "読み取り中…",
  houseNotFound: "このQRのハウスが見つかりません",

  // --- work ---------------------------------------------------------------
  house: "ハウス",
  block: "ブロック",
  lot: "栽培ロット",
  crop: "作物",
  task: "作業",
  worker: "作業者",
  selectTask: "作業をえらぶ",
  startWork: "作業を開始",
  endWork: "作業を終了",
  elapsed: "経過",
  startedAt: "開始",
  endedAt: "終了",
  breakTime: "休憩",
  addBreak: "休憩を追加",
  workingNow: "作業中です",
  confirmEnd: "作業を終了しますか？",
  note: "メモ",
  otherTask: "その他の作業",

  // --- harvest ------------------------------------------------------------
  harvest: "収穫",
  harvestQty: "収穫量",
  quantity: "数量",
  unit: "単位",
  grade: "等級",
  containers: "コンテナ数",
  addHarvest: "収穫を記録",
  harvestSaved: "収穫を記録しました",
  totalToday: "今日の合計",

  // --- material -----------------------------------------------------------
  material: "資材",
  materials: "農薬・肥料",
  materialUsed: "使用した資材",
  amount: "使用量",
  dilution: "希釈倍率",
  selectMaterial: "資材をえらぶ",
  ppe: "保護具",
  weather: "天気",
  materialSaved: "使用量を記録しました",
  phiWarning: "この農薬の収穫前日数の期間内です。管理者に確認してください。",

  // --- quality ------------------------------------------------------------
  quality: "品質",
  reportQuality: "品質を報告",
  issueCategory: "種類",
  severity: "程度",
  severityLow: "軽い",
  severityMedium: "ふつう",
  severityHigh: "重い",
  description: "内容",
  qualitySaved: "報告しました",

  // --- photo --------------------------------------------------------------
  photo: "写真",
  takePhoto: "写真をとる",
  photoAdded: "写真を追加しました",
  photos: "写真",

  // --- my page / productivity --------------------------------------------
  myProductivity: "わたしの記録",
  perHour: "1時間あたり",
  myAverage: "自分の平均",
  farmAverage: "みんなの平均",
  vsLastMonth: "前月比",
  workedTime: "作業時間",
  trend: "推移",
  last7days: "7日間",
  noDataYet: "まだデータがありません",
  keepGoing: "この調子です",

  // --- sync ---------------------------------------------------------------
  online: "オンライン",
  offline: "オフライン（あとで送信します）",
  /** Header-chip variant. The full sentence does not fit beside the worker's
   *  name on a 360px phone and was being truncated to "オフライン（あとで送信…",
   *  which lost both the reassurance and the unsent count. */
  offlineShort: "オフライン",
  pendingSync: "未送信",
  syncing: "送信中…",
  synced: "送信しました",
  syncFailed: "送信できませんでした",
  savedOnDevice: "端末に保存しました",
  syncNow: "いま送信",
} as const;

export type I18nKey = keyof typeof ja;
type Dict = Partial<Record<I18nKey, string>>;

const en: Dict = {
  appName: "FY agri Farm",
  save: "Save", cancel: "Cancel", confirm: "Confirm", back: "Back", next: "Next",
  yes: "Yes", no: "No", close: "Close", delete: "Delete", loading: "Loading…",
  today: "Today", thisMonth: "This month", minutes: "min", hours: "h", retry: "Retry",
  login: "Log in", logout: "Log out", employeeCode: "Employee No.", pin: "PIN",
  loginFailed: "Wrong employee number or PIN", selectLanguage: "Choose language",
  todaysWork: "Today's work", noWorkToday: "No tasks scheduled today",
  scanToStart: "Scan a QR code to start", inProgress: "Working", planned: "Planned",
  done: "Done", myPage: "My page", greetingMorning: "Good morning", greetingDay: "Hello",
  scan: "Scan QR", scanHouseQr: "Scan the QR code on the greenhouse",
  cameraPermission: "Please allow camera access", cameraUnavailable: "Camera unavailable",
  selectManually: "Choose manually", scanning: "Scanning…", houseNotFound: "Greenhouse not found",
  house: "House", block: "Block", lot: "Lot", crop: "Crop", task: "Task", worker: "Worker",
  selectTask: "Choose a task", startWork: "Start work", endWork: "End work", elapsed: "Elapsed",
  startedAt: "Started", endedAt: "Ended", breakTime: "Break", addBreak: "Add break",
  workingNow: "You are working", confirmEnd: "End this task?", note: "Note", otherTask: "Other task",
  harvest: "Harvest", harvestQty: "Harvest amount", quantity: "Quantity", unit: "Unit",
  grade: "Grade", containers: "Containers", addHarvest: "Record harvest",
  harvestSaved: "Harvest recorded", totalToday: "Today's total",
  material: "Material", materials: "Pesticide / Fertilizer", materialUsed: "Material used",
  amount: "Amount", dilution: "Dilution", selectMaterial: "Choose material", ppe: "Protective gear",
  weather: "Weather", materialSaved: "Usage recorded",
  phiWarning: "Within the pre-harvest interval for this pesticide. Please check with your manager.",
  quality: "Quality", reportQuality: "Report a quality issue", issueCategory: "Type",
  severity: "Severity", severityLow: "Minor", severityMedium: "Medium", severityHigh: "Serious",
  description: "Details", qualitySaved: "Reported",
  photo: "Photo", takePhoto: "Take a photo", photoAdded: "Photo added", photos: "Photos",
  myProductivity: "My records", perHour: "Per hour", myAverage: "My average",
  farmAverage: "Farm average", vsLastMonth: "vs last month", workedTime: "Time worked",
  trend: "Trend", last7days: "Last 7 days", noDataYet: "No data yet", keepGoing: "Keep it up",
  online: "Online", offline: "Offline (will send later)", offlineShort: "Offline", pendingSync: "Not sent",
  syncing: "Sending…", synced: "Sent", syncFailed: "Could not send",
  savedOnDevice: "Saved on device", syncNow: "Send now",
};

const vi: Dict = {
  appName: "FY agri Nông trại",
  save: "Lưu", cancel: "Hủy", confirm: "Xác nhận", back: "Quay lại", next: "Tiếp",
  yes: "Có", no: "Không", close: "Đóng", delete: "Xóa", loading: "Đang tải…",
  today: "Hôm nay", thisMonth: "Tháng này", minutes: "phút", hours: "giờ", retry: "Thử lại",
  login: "Đăng nhập", logout: "Đăng xuất", employeeCode: "Mã nhân viên", pin: "Mã PIN",
  loginFailed: "Sai mã nhân viên hoặc mã PIN", selectLanguage: "Chọn ngôn ngữ",
  todaysWork: "Công việc hôm nay", noWorkToday: "Hôm nay không có lịch",
  scanToStart: "Quét mã QR để bắt đầu", inProgress: "Đang làm", planned: "Kế hoạch",
  done: "Xong", myPage: "Trang của tôi", greetingMorning: "Chào buổi sáng", greetingDay: "Xin chào",
  scan: "Quét QR", scanHouseQr: "Quét mã QR trên nhà kính",
  cameraPermission: "Vui lòng cho phép dùng camera", cameraUnavailable: "Không dùng được camera",
  selectManually: "Chọn thủ công", scanning: "Đang quét…", houseNotFound: "Không tìm thấy nhà kính",
  house: "Nhà kính", block: "Khu", lot: "Lô trồng", crop: "Cây trồng", task: "Công việc",
  worker: "Người làm", selectTask: "Chọn công việc", startWork: "Bắt đầu", endWork: "Kết thúc",
  elapsed: "Đã làm", startedAt: "Bắt đầu", endedAt: "Kết thúc", breakTime: "Nghỉ",
  addBreak: "Thêm giờ nghỉ", workingNow: "Bạn đang làm việc", confirmEnd: "Kết thúc công việc?",
  note: "Ghi chú", otherTask: "Công việc khác",
  harvest: "Thu hoạch", harvestQty: "Lượng thu hoạch", quantity: "Số lượng", unit: "Đơn vị",
  grade: "Loại", containers: "Số thùng", addHarvest: "Ghi thu hoạch",
  harvestSaved: "Đã ghi thu hoạch", totalToday: "Tổng hôm nay",
  material: "Vật tư", materials: "Thuốc / Phân bón", materialUsed: "Vật tư đã dùng",
  amount: "Lượng dùng", dilution: "Tỷ lệ pha", selectMaterial: "Chọn vật tư",
  ppe: "Đồ bảo hộ", weather: "Thời tiết", materialSaved: "Đã ghi lượng dùng",
  phiWarning: "Đang trong thời gian cách ly của thuốc này. Hãy hỏi quản lý.",
  quality: "Chất lượng", reportQuality: "Báo cáo chất lượng", issueCategory: "Loại",
  severity: "Mức độ", severityLow: "Nhẹ", severityMedium: "Trung bình", severityHigh: "Nặng",
  description: "Nội dung", qualitySaved: "Đã báo cáo",
  photo: "Ảnh", takePhoto: "Chụp ảnh", photoAdded: "Đã thêm ảnh", photos: "Ảnh",
  myProductivity: "Kết quả của tôi", perHour: "Mỗi giờ", myAverage: "Trung bình của tôi",
  farmAverage: "Trung bình nông trại", vsLastMonth: "So tháng trước", workedTime: "Thời gian làm",
  trend: "Biểu đồ", last7days: "7 ngày qua", noDataYet: "Chưa có dữ liệu", keepGoing: "Cố lên",
  online: "Trực tuyến", offline: "Ngoại tuyến (sẽ gửi sau)", offlineShort: "Ngoại tuyến", pendingSync: "Chưa gửi",
  syncing: "Đang gửi…", synced: "Đã gửi", syncFailed: "Không gửi được",
  savedOnDevice: "Đã lưu trên máy", syncNow: "Gửi ngay",
};

const id: Dict = {
  appName: "FY agri Pertanian",
  save: "Simpan", cancel: "Batal", confirm: "Konfirmasi", back: "Kembali", next: "Lanjut",
  yes: "Ya", no: "Tidak", close: "Tutup", delete: "Hapus", loading: "Memuat…",
  today: "Hari ini", thisMonth: "Bulan ini", minutes: "menit", hours: "jam", retry: "Coba lagi",
  login: "Masuk", logout: "Keluar", employeeCode: "Nomor karyawan", pin: "PIN",
  loginFailed: "Nomor karyawan atau PIN salah", selectLanguage: "Pilih bahasa",
  todaysWork: "Pekerjaan hari ini", noWorkToday: "Tidak ada jadwal hari ini",
  scanToStart: "Pindai QR untuk mulai", inProgress: "Sedang bekerja", planned: "Rencana",
  done: "Selesai", myPage: "Halaman saya", greetingMorning: "Selamat pagi", greetingDay: "Halo",
  scan: "Pindai QR", scanHouseQr: "Pindai kode QR di rumah kaca",
  cameraPermission: "Izinkan akses kamera", cameraUnavailable: "Kamera tidak tersedia",
  selectManually: "Pilih manual", scanning: "Memindai…", houseNotFound: "Rumah kaca tidak ditemukan",
  house: "Rumah kaca", block: "Blok", lot: "Lot tanam", crop: "Tanaman", task: "Pekerjaan",
  worker: "Pekerja", selectTask: "Pilih pekerjaan", startWork: "Mulai kerja", endWork: "Selesai kerja",
  elapsed: "Berjalan", startedAt: "Mulai", endedAt: "Selesai", breakTime: "Istirahat",
  addBreak: "Tambah istirahat", workingNow: "Anda sedang bekerja", confirmEnd: "Akhiri pekerjaan?",
  note: "Catatan", otherTask: "Pekerjaan lain",
  harvest: "Panen", harvestQty: "Jumlah panen", quantity: "Jumlah", unit: "Satuan",
  grade: "Kelas", containers: "Jumlah wadah", addHarvest: "Catat panen",
  harvestSaved: "Panen tercatat", totalToday: "Total hari ini",
  material: "Bahan", materials: "Pestisida / Pupuk", materialUsed: "Bahan terpakai",
  amount: "Jumlah pakai", dilution: "Pengenceran", selectMaterial: "Pilih bahan",
  ppe: "Alat pelindung", weather: "Cuaca", materialSaved: "Pemakaian tercatat",
  phiWarning: "Masih dalam masa tunggu panen pestisida ini. Tanyakan ke manajer.",
  quality: "Kualitas", reportQuality: "Laporkan masalah kualitas", issueCategory: "Jenis",
  severity: "Tingkat", severityLow: "Ringan", severityMedium: "Sedang", severityHigh: "Berat",
  description: "Keterangan", qualitySaved: "Dilaporkan",
  photo: "Foto", takePhoto: "Ambil foto", photoAdded: "Foto ditambahkan", photos: "Foto",
  myProductivity: "Catatan saya", perHour: "Per jam", myAverage: "Rata-rata saya",
  farmAverage: "Rata-rata kebun", vsLastMonth: "vs bulan lalu", workedTime: "Waktu kerja",
  trend: "Tren", last7days: "7 hari terakhir", noDataYet: "Belum ada data", keepGoing: "Tetap semangat",
  online: "Online", offline: "Offline (dikirim nanti)", offlineShort: "Offline", pendingSync: "Belum terkirim",
  syncing: "Mengirim…", synced: "Terkirim", syncFailed: "Gagal mengirim",
  savedOnDevice: "Tersimpan di perangkat", syncNow: "Kirim sekarang",
};

const zh: Dict = {
  appName: "FY agri 农场管理",
  save: "保存", cancel: "取消", confirm: "确认", back: "返回", next: "下一步",
  yes: "是", no: "否", close: "关闭", delete: "删除", loading: "加载中…",
  today: "今天", thisMonth: "本月", minutes: "分钟", hours: "小时", retry: "重试",
  login: "登录", logout: "退出", employeeCode: "员工编号", pin: "密码",
  loginFailed: "员工编号或密码错误", selectLanguage: "选择语言",
  todaysWork: "今天的工作", noWorkToday: "今天没有安排",
  scanToStart: "扫描二维码开始作业", inProgress: "作业中", planned: "计划",
  done: "完成", myPage: "我的页面", greetingMorning: "早上好", greetingDay: "您好",
  scan: "扫描二维码", scanHouseQr: "请扫描大棚上的二维码",
  cameraPermission: "请允许使用相机", cameraUnavailable: "相机不可用",
  selectManually: "手动选择", scanning: "扫描中…", houseNotFound: "找不到该大棚",
  house: "大棚", block: "区块", lot: "种植批次", crop: "作物", task: "作业",
  worker: "作业者", selectTask: "选择作业", startWork: "开始作业", endWork: "结束作业",
  elapsed: "已用时", startedAt: "开始", endedAt: "结束", breakTime: "休息",
  addBreak: "添加休息", workingNow: "正在作业", confirmEnd: "要结束作业吗？",
  note: "备注", otherTask: "其他作业",
  harvest: "收获", harvestQty: "收获量", quantity: "数量", unit: "单位",
  grade: "等级", containers: "箱数", addHarvest: "记录收获",
  harvestSaved: "已记录收获", totalToday: "今天合计",
  material: "物资", materials: "农药 / 肥料", materialUsed: "使用的物资",
  amount: "使用量", dilution: "稀释倍数", selectMaterial: "选择物资",
  ppe: "防护用品", weather: "天气", materialSaved: "已记录使用量",
  phiWarning: "仍在该农药的安全间隔期内，请与管理者确认。",
  quality: "品质", reportQuality: "报告品质问题", issueCategory: "类型",
  severity: "程度", severityLow: "轻微", severityMedium: "中等", severityHigh: "严重",
  description: "内容", qualitySaved: "已报告",
  photo: "照片", takePhoto: "拍照", photoAdded: "已添加照片", photos: "照片",
  myProductivity: "我的记录", perHour: "每小时", myAverage: "我的平均",
  farmAverage: "农场平均", vsLastMonth: "环比上月", workedTime: "作业时间",
  trend: "趋势", last7days: "近7天", noDataYet: "暂无数据", keepGoing: "继续保持",
  online: "在线", offline: "离线（稍后发送）", offlineShort: "离线", pendingSync: "未发送",
  syncing: "发送中…", synced: "已发送", syncFailed: "发送失败",
  savedOnDevice: "已保存到本机", syncNow: "立即发送",
};

const DICTS: Record<Lang, Dict> = { JA: ja, EN: en, VI: vi, ID: id, ZH: zh };

export const LANG_LABEL: Record<Lang, string> = {
  JA: "日本語",
  EN: "English",
  VI: "Tiếng Việt",
  ID: "Bahasa Indonesia",
  ZH: "中文",
};

export const LANG_FLAG: Record<Lang, string> = {
  JA: "🇯🇵", EN: "🇬🇧", VI: "🇻🇳", ID: "🇮🇩", ZH: "🇨🇳",
};

export const ALL_LANGS: Lang[] = ["JA", "EN", "VI", "ID", "ZH"];

export type Translator = (key: I18nKey) => string;

/** Build a translator for a locale, falling back to Japanese per-key. */
export function makeT(lang: Lang): Translator {
  const dict = DICTS[lang] ?? {};
  return (key) => dict[key] ?? ja[key];
}

/** Pick the localized TaskType label carried on the row itself. */
export function taskName(
  t: { name: string; nameEn?: string | null; nameVi?: string | null; nameId?: string | null; nameZh?: string | null },
  lang: Lang,
): string {
  switch (lang) {
    case "EN": return t.nameEn || t.name;
    case "VI": return t.nameVi || t.name;
    case "ID": return t.nameId || t.name;
    case "ZH": return t.nameZh || t.name;
    default: return t.name;
  }
}
