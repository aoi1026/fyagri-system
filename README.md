<p align="center">
  <img src="docs/banner.svg" alt="FY agri 農場統合管理システム" width="100%">
</p>

<h1 align="center">FY agri — 農場統合管理システム</h1>

<p align="center">
  <strong>ハウス × 栽培ロット × 作業 × 作業者</strong> を軸とした農場データ基盤<br>
  約60名・約300棟のハウス運営を、Excel から一元管理へ。
</p>

<p align="center">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=next.js">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white">
  <img alt="Prisma" src="https://img.shields.io/badge/Prisma-6-2D3748?style=flat-square&logo=prisma&logoColor=white">
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-offline--first-5A0FC8?style=flat-square">
  <img alt="License" src="https://img.shields.io/badge/license-Proprietary-lightgrey?style=flat-square">
</p>

---

## 目次

- [このシステムについて](#このシステムについて)
- [スクリーンショット](#スクリーンショット)
- [設計の中心 — 4軸データモデル](#設計の中心--4軸データモデル)
- [設計判断とその理由](#設計判断とその理由)
- [オフライン同期の仕組み](#オフライン同期の仕組み)
- [アーキテクチャ](#アーキテクチャ)
- [セットアップ](#セットアップ)
- [ディレクトリ構成](#ディレクトリ構成)
- [検証](#検証)
- [なぜ AppSheet 単体ではなく Next.js か](#なぜ-appsheet-単体ではなく-nextjs-か)
- [デモ環境](#デモ環境)
- [本番デプロイ構成](#本番デプロイ構成)
- [ライセンス](#ライセンス)

---

## このシステムについて

Excel をスマートフォンに置き換えることが目的ではありません。
**作業者 × ハウス × 栽培ロット × 作業 × 作業時間 × 収穫量 × 品質** を一つにつなぎ、
栽培改善・生産性向上・公平な評価・人材育成・品質向上・作業標準化につなげるための基盤です。

### 対象業務と実装状況

| 業務 | 実装 | 画面 |
|---|:--:|---|
| 栽培管理（ハウス・栽培ロット） | ✅ | ハウスカルテ / 栽培ロット履歴 |
| 日次作業計画・配員 | ✅ | 作業計画・配員（計画 vs 実績） |
| 作業実績・工数管理 | ✅ | 現場アプリ（開始/終了） / 作業者別集計 |
| ハウス別収穫量管理 | ✅ | ハウスカルテ / ダッシュボード |
| 個人生産性の可視化 | ✅ | マイページ / 生産性 |
| 品質管理・トレーサビリティ | ✅ | 品質管理 / ハウスカルテ |
| 農薬・肥料使用履歴 | ✅ | 農薬・肥料（GAP CSV 出力対応） |
| 月次棚卸 | ✅ | 棚卸（理論在庫との差異管理） |
| オフライン対応 | ✅ | IndexedDB アウトボックス + 自動同期 |
| 多言語対応（日/英/越/尼/中） | ✅ | 現場アプリ全画面 |
| QR によるハウス自動判定 | ✅ | QR発行 / スキャン |

---

## スクリーンショット

### 現場アプリ（作業者向け PWA）

個人スマートフォンで動作します。**文字入力は一切不要**、すべて大きなボタンとテンキーで完結します。

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/01-login-lang.png" alt="言語選択とログイン"><br><sub><b>言語選択 → 社員番号</b><br>母語を選んでから読み始められるよう、言語切替を最初に置いています</sub></td>
    <td width="33%"><img src="docs/screenshots/03-login-pin.png" alt="暗証番号入力"><br><sub><b>暗証番号</b><br>OS キーボードは使わず、専用テンキーで入力</sub></td>
    <td width="33%"><img src="docs/screenshots/04-worker-home.png" alt="今日の作業"><br><sub><b>今日の作業</b><br>主動線は QR スキャン。計画からの直接開始も可能</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/07-house-context.png" alt="ハウス自動判定"><br><sub><b>QR 読取後の自動判定</b><br>1スキャンでブロック・ハウス・栽培ロット・作物が確定</sub></td>
    <td><img src="docs/screenshots/08-work-active.png" alt="作業中"><br><sub><b>作業中</b><br>経過時間と、収穫・写真・資材・品質の4アクション</sub></td>
    <td><img src="docs/screenshots/09-harvest-keypad.png" alt="収穫量入力"><br><sub><b>収穫量入力</b><br>単位は作物が決めるため選択不要（大葉＝束／いちご＝kg）</sub></td>
  </tr>
</table>

#### オフライン時の挙動

<img src="docs/screenshots/10-offline-pending.png" alt="オフライン時も記録できる" width="330" align="right">

圃場内で電波が切れても、作業は**一切止まりません**。

- バッジは茶色の「**オフライン（あとで送信します）**」— エラーではなく通常状態として表示
- 収穫 240 束は即座に受理され、`今日の合計` に反映
- 記録は IndexedDB に保存され、通信回復時に自動送信

「オフライン＝故障」に見えるアプリは現場で使われなくなり、紙に戻ります。
そのため**オフラインを異常として扱わない**ことを UI 原則にしています。

<br clear="right">

### 管理コンソール（管理者向け）

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/12-admin-dashboard.png" alt="ダッシュボード"><br><sub><b>ダッシュボード</b><br>稼働状況・本日収穫・品質アラート・<b>通信が不安定なハウス</b></sub></td>
    <td width="50%"><img src="docs/screenshots/13-house-karte.png" alt="ハウスカルテ"><br><sub><b>ハウスカルテ</b><br>作業・収穫・農薬肥料・品質を<b>1本の時系列</b>に統合</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/14-productivity.png" alt="生産性"><br><sub><b>生産性</b><br>作物ごとに固有単位で比較。順位ではなく中央値との差で表示</sub></td>
    <td><img src="docs/screenshots/15-materials-gap.png" alt="農薬・肥料使用履歴"><br><sub><b>農薬・肥料使用履歴</b><br>登録番号・希釈・保護具・天候まで記録。GAP 監査用 CSV 出力</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/16-plan.png" alt="作業計画・配員"><br><sub><b>作業計画・配員</b><br>予定工数と実績工数を同一表で対比</sub></td>
    <td><img src="docs/screenshots/20-qr-labels.png" alt="QRラベル発行"><br><sub><b>QRラベル発行</b><br>ハウス貼付用。誤り訂正レベル H、ハウス番号を大きく併記</sub></td>
  </tr>
</table>

<details>
<summary><b>その他の画面（品質管理・棚卸・作業者）</b></summary>
<br>
<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/17-quality.png" alt="品質管理"><br><sub><b>品質管理</b><br>発生時の作業者・作業内容を併記（責任の自動確定はしない）</sub></td>
    <td width="33%"><img src="docs/screenshots/18-inventory.png" alt="月次棚卸"><br><sub><b>月次棚卸</b><br>理論在庫との差異と「2ヶ月連続」フラグ</sub></td>
    <td width="33%"><img src="docs/screenshots/19-workers.png" alt="作業者"><br><sub><b>作業者</b><br>雇用区分・言語・稼働実績・労務費概算</sub></td>
  </tr>
</table>
</details>

---

## 設計の中心 — 4軸データモデル

すべての記録は次の4軸で結ばれます。この構造があるからこそ、
「7月の A-053 の大葉は、誰が何時間かけて何束採ったのか」が単一クエリで answerable になります。

```
   Block ──▶ House ──▶ CultivationLot ──▶ HarvestRecord
  (ブロック)  (ハウス)     (栽培ロット)         (収穫実績)
                │              │  │
                │              │  └──▶ MaterialUsage  (農薬・肥料使用履歴)
                │              │  └──▶ QualityIssue   (品質問題)
                │              │  └──▶ Photo          (写真)
                │              │
                └──────────────┴──▶ WorkSession ◀── Worker ◀── WorkAssignment
                                    (作業実績)      (作業者)     (日次配員)
                                         ▲
                                     TaskType (作業種別・多言語)
```

**中心テーブルは `WorkSession`（作業実績）です。**
「誰が・いつ・どのハウスで・何の作業を・何分」を1行で表し、
収穫量・資材使用・品質報告・写真がすべてここにぶら下がります。

---

## 設計判断とその理由

実装上、意識的に選んだ判断とその根拠です。

### 1. 収穫量は「作物固有の単位」で扱い、kg 換算値を併記する

大葉は**束**、いちごは**kg** で数えます。
大葉の収穫ペースを「kg/時」で現場に示しても意味が通じません。

```prisma
model Crop {
  primaryUnit Unit   @default(KG)  // BUNCH / KG
  unitToKg    Float  @default(1)   // 束 = 0.02kg
}
```

そこで **native quantity と kg 換算値の両方**を保持し、
人が読む場所では常に現場の単位、横断比較では kg を使います。
単位はロットの作物が決めるため、**端末は単位を送りません** — 同じ列に2つの単位が混ざる
という、表計算ベースの収穫記録で最も多いデータ破損を構造的に防ぎます。

### 2. 生産性は「順位」ではなく「分布」で見せる

ご要望にあった「単純なランキングではなく、評価・教育・作業改善につなげたい」を
そのまま UI の制約に落としました。

| 見せるもの | 見せないもの |
|---|---|
| 自分の効率（束/時） | 順位（#47 / 60） |
| 農場の中央値・四分位範囲 | 他人の名前入りランキング |
| 前月比・14日推移 | 総合スコア |

<img src="docs/screenshots/05-worker-productivity.png" alt="マイページ" width="300" align="right">

作業者本人の画面（右）では、農場全体の分布帯の中に自分の位置が点で示されます。
中央値は「みんなの真ん中」としてラベル付けし、**最大値はあえて無記名**にしています —
超えるべきスコアではなく、到達しうる範囲として見せるためです。

管理者側の一覧は効率順に並びますが、**順位番号は一切表示しません**。
「12 束/h（中央値 15 に対して −20%）」は作業方法の会話を始めますが、
「60人中47位」は別の会話を始めてしまうためです。

<br clear="right">

### 3. 品質記録は「証拠」を集め、「責任」は判定しない

品質報告に「誰のせいか」を入力する欄はありません。
作業セッションが走っているため、**いつ・どのハウスで・誰が作業していたか**は自動的に紐づきます。
管理者はその事実を見て判断します — 自動確定はしません。

また、カテゴリと重大度はアイコンボタンのみで報告でき、自由記述は任意です。
日本語の文章入力を必須にすると、問題を最も早く見つける立場の人が使わなくなるためです。

### 4. 農薬記録は GAP 監査要件から逆算する

FY agri 様は **G-GAP / 有機JAS** の認証をお持ちです。
GLOBALG.A.P. / JGAP の監査では、散布1件ごとに次が問われます。

> 薬剤名・**農薬登録番号**・散布日時・対象ロット・散布面積・**希釈倍率**・作業者・**着用した保護具**

これらは**すべて散布のその場**で現場アプリから記録されます（保護具・天候はタップのみ）。
そのため監査資料は「過去の記憶からの再構成」ではなく**単なるクエリ**になります。
`収穫前日数（PHI）` の期間内に収穫作業を開始しようとすると警告が出ます。

### 5. 現場 UI は「軍手・直射日光・高齢者・非日本語話者」を前提にする

| 制約 | 実装 |
|---|---|
| 軍手・濡れた手 | 主要ボタン最小 **96px**、副次 64px |
| 直射日光下の廉価端末 | 淡色を排し、彩度の高い色のみ使用 |
| 老眼 | 基本 17px、数値は最大 72px。**ピンチズームは無効化しない** |
| 非日本語話者 | 現場アプリのみ5言語対応（管理画面は日本語のみ） |
| 文字入力が困難 | **OS キーボードを一切使わない**。全数値が専用テンキー |

管理画面を多言語化しないのは意図的な判断です。管理者は日本語話者であり、
翻訳対象を倍にしても現場の利益がないためです。

---

## オフライン同期の仕組み

圃場内は鉄骨ハウスに囲まれ、電波が不安定です。
**「入力したものを覚えている」だけでは不十分**で、**オフラインでも操作が完結する**必要があります。

```
 ┌─ 端末（スマートフォン） ────────────────────┐
 │                                              │
 │  UI ──▶ enqueue()  ──▶ IndexedDB outbox      │  ← ここで即座に「保存済み」
 │                            │                 │     （ネットワークを待たない）
 │  参照マスタ（300棟・作業種別・資材）          │
 │      └─ IndexedDB refdata（オフラインで解決） │
 └────────────────────────────┼─────────────────┘
                              │ online / visibilitychange / 20秒間隔
                              ▼
                    POST /api/sync  （最大50件バッチ）
                              │
                    ┌─────────┴──────────┐
                    │ 順序どおりに適用     │
                    │ clientUuid で冪等化  │
                    └─────────┬──────────┘
                              ▼
                        PostgreSQL
```

### 冪等性がすべての土台

端末は記録を作る**前**に `clientUuid` を採番します。この列は Postgres 側で `UNIQUE` です。

```prisma
model HarvestRecord {
  clientUuid String @unique   // 端末で採番 → 再送しても重複しない
}
```

通信が途中で切れて再送されるのは日常的に起きます。
`clientUuid` があるため、**同じバッチを何度送っても結果は変わりません**。

### 依存関係を持つ操作

`END_WORK` や `HARVEST` は、先行する `START_WORK` を**サーバ ID ではなく clientUuid** で参照します。
端末はサーバ ID を一度も見ていない可能性があるためです（2時間の作業を完全オフラインで完結できる）。

バッチは**作成順**に適用されます。先行操作がまだ届いていない場合、
依存する操作は `failed` として返り、端末側のキューに残って次回再送されます — 破棄はしません。

### 失敗しても記録を捨てない

| 状況 | 挙動 |
|---|---|
| バッチ全体の失敗（通信断・500） | 一括でバックオフ。個別の試行回数は消費しない |
| 個別操作の失敗 | 指数バックオフ（最大5分）で再試行 |
| 12回失敗 | 再試行は停止するが、**行は保持**して管理者が復旧できる状態にする |
| 写真 | 別キュー・低頻度。3MB の JPEG が 2KB の収穫記録を待たせない |

写真は端末側で長辺1600px / 品質0.7 に縮小してから保存します（実測 約8分の1）。

---

## アーキテクチャ

```
Next.js 15 (App Router) ── React 19 ── TypeScript 5.7
├── /login              PIN 認証（jose JWT / httpOnly Cookie）
├── /m/*                現場 PWA（クライアント主体・オフライン対応）
├── /admin/*            管理コンソール（React Server Components 主体）
└── /api
    ├── /sync           オフライン一括同期（冪等）
    ├── /photos         写真アップロード（別経路）
    ├── /ref/bootstrap  オフライン用マスタ一括配信
    └── /export/*       GAP 監査用 CSV（UTF-8 BOM 付き）

Prisma 6 ── PostgreSQL 16
Middleware（Edge）── JWT 検証のみ（DB アクセスなし）
Service Worker ── アプリシェルキャッシュ / API はキャッシュしない
```

### 技術選定の理由

| 選定 | 理由 |
|---|---|
| **PostgreSQL**（Cloud SQL） | 4軸の集計クエリが要件の中心。スプレッドシート系バックエンドでは 300棟 × 60名 × 日次の集計に耐えない |
| **PWA（ネイティブアプリではない）** | 個人端末が iOS / Android 混在。App Store 審査なしで即日配布・更新できる |
| **IndexedDB + 独自アウトボックス** | 汎用同期ライブラリでは「依存関係のある操作の順序保証」を表現できない |
| **RSC 主体の管理画面** | 集計結果のみ転送するため、300棟の一覧でも転送量が小さい |
| **Recharts を現場アプリで使わない** | 約100KB。作業者端末の回線を考え、推移グラフは自前 SVG（約2KB） |

---

## セットアップ

### 前提

- Node.js 20 以上
- PostgreSQL 16（標準ポート **5432**）

### 手順

```bash
git clone git@github.com:aoi1026/fyagri-system.git
cd fyagri-system
npm install

# ロールとデータベースを作成
sudo -u postgres psql -c "CREATE ROLE fyagri LOGIN PASSWORD 'your-password';"
sudo -u postgres psql -c "CREATE DATABASE fyagri OWNER fyagri ENCODING 'UTF8';"

cp .env.example .env        # DATABASE_URL に上記パスワードを設定
npm run setup               # prisma generate → db push → デモデータ投入

npm run dev
# http://localhost:3000
```

`npm run setup` は `prisma generate` → `prisma db push` → `db:seed` をまとめて実行します。
Docker は使用しません。既存の PostgreSQL インスタンスにデータベースを1つ追加するだけで動作します。

### デモアカウント

| 役割 | 社員番号 | 暗証番号 | 入口 |
|---|---|---|---|
| システム管理者 | `1001` | `9999` | `/admin` |
| 班長（管理者権限） | `1002` | `9999` | `/admin` |
| 作業者 | `1010` 〜 `1067` | `1234` | `/m` |

デモデータは**決定論的に生成**されます（固定シードの PRNG）。
同じコマンドから常に同じ農場が再現されるため、スクリーンショットや検証が安定します。

- 300棟 / 6ブロック / 2拠点（福岡・大分）
- 60名（正社員・パート・技能実習生・特定技能、5言語）
- 60日分の作業実績 約4,100件・収穫実績 約3,000件
- 作業者ごとに**習熟度と上達傾向**を持たせているため、分布帯・前月比が意味を持ちます

### 主なコマンド

```bash
npm run dev         # 開発サーバ
npm run build       # 本番ビルド（prisma generate 込み）
npm run serve       # ビルド + 本番起動（推奨）
npm run typecheck   # 型チェック
npm run db:studio   # Prisma Studio
npm run db:reset    # スキーマ再作成 + 再シード
```

> **⚠️ 画面のスタイルが当たらない場合**
>
> `next start` の実行中に `npm run build` を行うと、起動済みプロセスが
> 古いビルドの HTML を返す一方で `.next` の中身は新しいものに置き換わり、
> CSS ファイル名のハッシュが一致しなくなります。結果、スタイルシートが
> 404 になり **CSS が一切適用されていない生の HTML** が表示されます。
>
> ```bash
> # 復旧手順
> pkill -f next-server && rm -rf .next && npm run serve
> ```
>
> `npm run serve` はビルドと起動を1コマンドで行うため、この状態を回避できます。

---

## ディレクトリ構成

```
prisma/
  schema.prisma          4軸データモデル（全22モデル）
  seed.ts                決定論的デモデータ生成
src/
  app/
    login/               PIN 2段階ログイン
    m/                   現場 PWA
      scan/              QR 読取（BarcodeDetector → ZXing フォールバック）
      house/[id]/        スキャン後の自動判定・作業選択
      work/              作業中（収穫・写真・資材・品質）
      me/                マイページ（個人生産性）
    admin/               管理コンソール（9画面）
      houses/[code]/     ハウスカルテ（統合時系列）
    api/
      sync/              オフライン一括同期
      ref/bootstrap/     オフライン用マスタ配信
      export/materials/  GAP 監査 CSV
  components/
    mobile/              現場 UI（大ボタン・ボトムシート）
    admin/               管理 UI
    charts/              RateBand / Sparkline（依存ライブラリなし）
  lib/
    metrics.ts           生産性エンジン（分布・前月比・PHI 判定）
    offline/             outbox / photos / store / bootstrap
    i18n.ts              5言語辞書（日本語をフォールバック）
    date.ts              JST 作業日の取り扱い
scripts/
  smoke-sync.mjs         オフライン同期の E2E 検証
```

---

## 検証

オフライン同期は本システムで最も壊れやすく、壊れた時の被害が大きい部分です。
実際に起動したサーバに対する E2E 検証を同梱しています。

```bash
node scripts/smoke-sync.mjs
```

```
▶ first sync (as if connectivity just returned)
  ✓ HTTP 200
  ✓ all 5 ops ok
▶ replaying the identical batch (lost-response retry)
  ✓ replay all ok
▶ verifying no duplication
  ✓ 1 work session          ✓ 2 harvest records
  ✓ 1 material usage        ✓ stock decremented exactly once (2.5)
  ✓ session COMPLETED       ✓ duration nets out the 15min break (75)
  ✓ kg conversion (大葉 ×0.02)  ✓ unit taken from crop, not client
▶ dependency ordering: END_WORK before its START_WORK
  ✓ orphan END_WORK reports failed (kept for retry)
▶ auth
  ✓ unauthenticated sync rejected

✅ sync smoke test passed
```

検証内容は、同一バッチの再送で**収穫が二重計上されないこと**、
**在庫が二重に引き落とされないこと**、依存関係のある操作が
順序どおりに扱われること、未認証リクエストが拒否されることです。

---

## なぜ AppSheet 単体ではなく Next.js か

AppSheet + Google Workspace は第一候補として妥当な選択肢です。
実際、以下の要件は AppSheet でも十分に実現できます。

- 台帳的な入力フォーム
- 一覧・詳細表示
- 権限による表示制御

一方、本件の**中核要件**には、AppSheet 単体では構造的に難しいものが含まれます。

| 要件 | AppSheet 単体での課題 |
|---|---|
| **オフライン中の依存操作** | 「作業開始 → 収穫 → 作業終了」を完全オフラインで完結し、順序を保証して再送する制御が書けない |
| **300棟 × 60名 × 日次の集計** | Sheets バックエンドでは行数と集計コストが早期に限界に達する |
| **分布に基づく生産性表示** | 四分位・中央値の算出をクライアントで持つのは非現実的 |
| **QR 1スキャンでの多段自動判定** | ブロック→ハウス→ロット→作物→当日作業の解決をオフラインで行う必要がある |
| **GAP 監査用の厳密な出力** | 列構成・BOM・PHI 判定など、監査要件に合わせた作り込みが必要 |

**推奨する使い分け:**
現場入力と集計基盤は本システム（Next.js + Cloud SQL）で構築し、
Google Workspace は**引き続き活用**します — Looker Studio での経営レポート、
Drive への写真アーカイブ、Sheets へのエクスポート連携など、
「作るより繋ぐ方が早い」領域は Google 側に寄せる構成です。

---

## デモ環境

公開デモ: **https://demo.aoi-webstudio.com**

```
Cloudflare ─▶ nginx（TLS 終端 / demo.aoi-webstudio.com）
                └─▶ 127.0.0.1:3200  Next.js（pm2: fyagri-demo）
                        └─▶ 127.0.0.1:5432   PostgreSQL 16（ホスト常駐）
```

| 項目 | 設定 |
|---|---|
| プロセス管理 | pm2（`ecosystem.config.cjs`）。`pm2-sunhawk.service` により再起動後も自動復帰 |
| バインド | `next start -H 127.0.0.1 -p 3200` — nginx 以外から直接到達できないようにする |
| DB | 同ホストの PostgreSQL 16（`127.0.0.1:5432`）上の `fyagri` データベース。外部公開しない |
| 秘密情報 | `.env.production.local`（gitignore 済み）。`AUTH_SECRET` は `openssl rand -hex 32` |

### 運用コマンド

```bash
npm run build && pm2 restart fyagri-demo   # デプロイ
pm2 logs fyagri-demo                       # ログ
pm2 save                                   # 再起動後の復帰リストを更新
```

### デモデータの鮮度

シードは**実行日を最終日とする60日分**を生成します。放置すると翌日以降
「本日の稼働状況」が 0 件になり、初見の訪問者にはシステムが壊れて見えます。
`scripts/refresh-demo.sh` を日次で実行すると、常に当日データが存在する状態を保てます。
（訪問者が変更したデータも同時に初期化されるため、公開デモの自己修復にもなります）

```bash
# 有効化（毎日 03:10 JST）
(crontab -l 2>/dev/null; echo "10 3 * * * /home/sunhawk/Development/fyagri-system/scripts/refresh-demo.sh >> /home/sunhawk/.pm2/logs/fyagri-reseed.log 2>&1") | crontab -
```

> **注意:** 公開デモのため、README 記載のアカウントは誰でもログインできます。
> データは生成されたデモデータのみで、実データは含みません。

---

## 本番デプロイ構成

```
Cloud Run（Next.js / オートスケール）
  ├── Cloud SQL for PostgreSQL（プライベート IP）
  ├── Cloud Storage（現場写真 / STORAGE_DRIVER=gcs で切替）
  ├── Secret Manager（AUTH_SECRET / DB 認証情報）
  └── Cloud Scheduler（日次集計・バックアップ）
```

ストレージはドライバ層で抽象化しているため、`STORAGE_DRIVER` の切替のみで
ローカルディスク → Cloud Storage に移行できます（呼び出し側の変更は不要）。

### 環境変数

| 変数 | 説明 |
|---|---|
| `DATABASE_URL` | PostgreSQL 接続文字列 |
| `AUTH_SECRET` | セッション JWT 署名鍵（32文字以上・**本番で必ず変更**） |
| `STORAGE_DRIVER` | `local` / `gcs` |
| `APP_TZ` | 既定 `Asia/Tokyo` |

---

## ライセンス

本ソフトウェアはプロプライエタリです。無断での複製・再配布・商用利用を禁じます。

<br>

<p align="center">
  <sub>
    Designed &amp; developed by <a href="https://aoi-webstudio.com"><b>aoi-webstudio.com</b></a><br>
    © 2026 aoi-webstudio.com — All rights reserved.
  </sub>
</p>
