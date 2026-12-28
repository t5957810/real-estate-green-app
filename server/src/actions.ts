import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, eq } from "drizzle-orm";
import * as schema from "./schema";

const txSchema = z.object({
  building: z.string().trim().min(1),
  unit: z.string().trim().min(1),
  floor: z.number().int(),
  totalFloors: z.number().int().nullable().optional(),
  rooms: z.number().int().nullable().optional(),
  halls: z.number().int().nullable().optional(),
  baths: z.number().int().nullable().optional(),
  areaPing: z.number().nullable().optional(),
  housePing: z.number().nullable().optional(),
  parkingPing: z.number().nullable().optional(),
  parkingPriceWan: z.number().nullable().optional(),
  parkingType: z.string().trim().nullable().optional(),
  // 車位來源（通用多來源）：任一來源有提車位/車位價/車位坪
  // 時以該來源為主，parkingSource 標主來源名稱（自由文字，
  // 如「內政部」或自訂來源代稱）；另一來源值不同時
  // parkingAlt 並列保存、畫面並列呈現，不合併。未填時
  // 伺服器依逐筆 source 推導。
  parkingSource: z.string().trim().max(20).nullable().optional(),
  parkingAlt: z
    .object({
      source: z.string().trim().min(1).max(20),
      parkingPing: z.number().nullable().optional(),
      parkingPriceWan: z.number().nullable().optional(),
      parkingType: z.string().trim().nullable().optional(),
    })
    .nullable()
    .optional(),
  totalPriceWan: z.number().positive(),
  unitPriceWan: z.number().nullable().optional(),
  landPing: z.number().nullable().optional(),
  tradeDate: z.string().trim().min(1),
  source: z.string().trim().min(1),
  note: z.string().trim().optional(),
  category: z.enum(["general", "townhouse", "storefront", "office", "special"]).optional(),
});

const projectDataSchema = z.record(z.string(), z.unknown());

function parseProjectData(dataJson: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(dataJson) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** 使用者輸入字串一律 trim：社區名稱、
 *  別名、建商、地址、連結、備註、生活圈、搜尋關鍵字、偏好字串
 *  等，儲存與比對前都去頭尾空白，伺服器端也要做、不只前端，
 *  避免繞過表單存入帶空白字串。deepTrimStrings 遞迴處理物件/
 *  陣列裡的字串值（data、偏好），鍵名不動。 */
function deepTrimStrings<T>(value: T): T {
  if (typeof value === "string") return value.trim() as T;
  if (Array.isArray(value))
    return value.map((v) => deepTrimStrings(v)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepTrimStrings(v);
    }
    return out as T;
  }
  return value;
}

/* 生活圈：內政部實價登錄得不到的資訊，欄位保留為自由填寫、
   待查證（新增社區可填、匯入可帶入修正），不寫死對照表與
   選項，查不到留空、不猜。 */

/* 社區查詢別名（通用多來源）：存 data.aliases，鍵為來源
   代稱、值為該來源的查詢別名，如 {moi:"內政部查詢名",
   OOO:"另一來源查詢名", XX:"再一來源查詢名",
   other:["其他別名"]}。moi 為內政部固定鍵，其餘來源用
   自訂鍵（英文字母開頭、英數與 -_、最長 20 字），程式
   不寫死任何特定來源鍵；other 為不分來源的其他別名陣列。
   全部選填。查證時每個來源優先用該來源別名查詢、其次
   other、最後社區名稱，實際查詢名記錄在 sourceSummaries
   note／discrepancies。正規化：去空白、與社區名稱相同者
   移除、重複別名去重（other 與來源別名重複時只留來源
   別名；來源別名彼此相同是各來源查詢名、保留不去重），
   全空回 null 不寫欄位。別名與其他社區名稱相同只回警告
   提示、不擋下（同名建案可能存在）。搜尋可搜全部別名。 */
interface CommunityAliases {
  moi?: string;
  other: string[];
  [sourceKey: string]: string | string[] | undefined;
}
const ALIAS_SOURCE_KEY = /^[A-Za-z][A-Za-z0-9_-]{0,19}$/;
const aliasInputSchema = z.looseObject({
  moi: z.string().trim().max(60).optional(),
  other: z
    .union([
      z.string().max(500),
      z.array(z.string().trim().max(60)).max(20),
    ])
    .optional(),
});
const aliasResponseSchema = z
  .looseObject({
    moi: z.string().optional(),
    other: z.array(z.string()),
  })
  .nullable();
type AliasInput = z.infer<typeof aliasInputSchema> & Record<string, unknown>;

function normalizeAliases(
  input: AliasInput | undefined | null,
  name: string,
): CommunityAliases | null {
  if (!input) return null;
  const nameKey = name.trim().toLowerCase();
  const cleanSource = (v: unknown): string | undefined => {
    const trimmed = typeof v === "string" ? v.trim() : "";
    return trimmed && trimmed.toLowerCase() !== nameKey ? trimmed : undefined;
  };
  const sources: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "other" || key === "others") continue;
    if (!ALIAS_SOURCE_KEY.test(key)) continue;
    const cleaned = cleanSource(value);
    if (cleaned) sources[key] = cleaned;
  }
  const seen = new Set<string>([
    nameKey,
    ...Object.values(sources).map((v) => v.toLowerCase()),
  ]);
  const rawOther =
    typeof input.other === "string"
      ? input.other.split(/[,，、;；\n]+/)
      : Array.isArray(input.other)
        ? input.other
        : [];
  const other: string[] = [];
  for (const item of rawOther) {
    const trimmed = typeof item === "string" ? item.trim() : "";
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
    seen.add(trimmed.toLowerCase());
    other.push(trimmed);
  }
  if (Object.keys(sources).length === 0 && other.length === 0) return null;
  return { ...sources, other };
}

/** 讀既有 data.aliases（容忍 other 字串形式與任意自訂來源
 *  鍵），正規化後回傳；無有效別名回 null。 */
function parseStoredAliases(
  raw: unknown,
  name: string,
): CommunityAliases | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const input: Record<string, unknown> = { ...r };
  if (input["other"] == null && r["others"] != null)
    input["other"] = r["others"];
  return normalizeAliases(input as AliasInput, name);
}

/** 別名與其他社區名稱衝突：只提示、不擋下（同名建案可能存在，
 *  搜尋時兩個社區都會出現）。 */
function aliasConflictWarnings(
  aliases: CommunityAliases | null,
  projects: { slug: string; name: string }[],
  excludeSlug?: string,
): string[] {
  if (!aliases) return [];
  const values = [
    ...new Set(
      Object.entries(aliases)
        .flatMap(([key, value]) =>
          key === "other" ? (value as string[]) : [value as string],
        )
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const warnings: string[] = [];
  for (const value of values) {
    const clash = projects.find(
      (p) =>
        p.slug !== excludeSlug &&
        p.name.trim().toLowerCase() === value.toLowerCase(),
    );
    if (clash) {
      warnings.push(
        `別名「${value}」與清單裡的社區「${clash.name}」同名，仍已儲存；搜尋「${value}」時兩個社區都會出現，查證時請確認分得出來`,
      );
    }
  }
  return warnings;
}

/* 資料查核（通用多來源）：逐案查核工作驗證後以 importData
   寫入 data.verification
   {status:"complete"|"partial", checkedAt:"YYYY-MM-DD",
    items:{transactions,buildingStructure,salesMatrix,basicInfo,
           schoolDistrict,ageBasis,specialTransactions} 七項布林,
    sources:{moi:"verified"|"limited"|"pending", OOO:"verified", ...},
    note:"查核摘要與待查證項"}。
   sources 為通用鍵值：moi 為內政部固定鍵，其餘來源用自訂
   鍵（同 aliases 鍵規則），狀態 verified／limited／pending，
   limited＝該來源未完整讀取（如只讀到彙總），資料以其他
   來源補齊並交叉查證；畫面通用顯示每個來源鍵與狀態。
   status=complete 僅當 items 七項全 true，伺服器正規化把關（未全
   true 強制 partial 並回 warnings，不讓畫面誤標完成）。
   匯入未帶 verification 時保留既有查核紀錄不清除；帶新明細／
   銷售表或基本資訊有變動、且未同時帶新 verification 時，自動
   降為 partial、把受影響項目改回未完成並在 note 註明需複查
   （只改差異說明等文字小修不降級，由查核工作判斷）。 */
const VERIFICATION_ITEM_KEYS = [
  "transactions",
  "buildingStructure",
  "salesMatrix",
  "basicInfo",
  "schoolDistrict",
  "ageBasis",
  "specialTransactions",
] as const;
const VERIFICATION_ITEM_LABELS: Record<string, string> = {
  transactions: "成交筆數對帳",
  buildingStructure: "棟別門牌欄結構",
  salesMatrix: "銷售表對帳",
  basicInfo: "基本資訊",
  schoolDistrict: "學區里鄰",
  ageBasis: "屋齡依據",
  specialTransactions: "特殊交易標記",
};
interface CommunityVerification {
  status: "complete" | "partial";
  checkedAt: string;
  items: Record<string, boolean>;
  sources: Record<string, string>;
  note: string;
}
function normalizeVerification(
  raw: unknown,
  warnings: string[],
): CommunityVerification | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const rawItems =
    r["items"] && typeof r["items"] === "object" && !Array.isArray(r["items"])
      ? (r["items"] as Record<string, unknown>)
      : {};
  const items: Record<string, boolean> = {};
  for (const key of VERIFICATION_ITEM_KEYS) items[key] = rawItems[key] === true;
  const rawSources =
    r["sources"] &&
    typeof r["sources"] === "object" &&
    !Array.isArray(r["sources"])
      ? (r["sources"] as Record<string, unknown>)
      : {};
  const sources: Record<string, string> = {};
  for (const [key, v] of Object.entries(rawSources)) {
    if (!ALIAS_SOURCE_KEY.test(key)) continue;
    sources[key] =
      v === "verified" || v === "limited" || v === "pending" ? v : "pending";
  }
  if (Object.keys(sources).length === 0) sources["moi"] = "pending";
  const checkedAtRaw =
    typeof r["checkedAt"] === "string" ? r["checkedAt"].trim() : "";
  const checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(checkedAtRaw)
    ? checkedAtRaw
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Taipei",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
  if (checkedAtRaw && checkedAt !== checkedAtRaw)
    warnings.push(
      `verification.checkedAt「${checkedAtRaw}」格式須為 YYYY-MM-DD，已改用今日 ${checkedAt}`,
    );
  const allDone = VERIFICATION_ITEM_KEYS.every((k) => items[k]);
  let status: "complete" | "partial" =
    r["status"] === "complete" ? "complete" : "partial";
  if (status === "complete" && !allDone) {
    status = "partial";
    const missing = VERIFICATION_ITEM_KEYS.filter((k) => !items[k])
      .map((k) => VERIFICATION_ITEM_LABELS[k])
      .join("、");
    warnings.push(
      `verification 標 complete 但未全完成（缺：${missing}），已改 partial，七項全 true 才顯示資料查核完成`,
    );
  }
  return {
    status,
    checkedAt,
    items,
    sources,
    note: typeof r["note"] === "string" ? r["note"].trim() : "",
  };
}

/* SPA 定向失效：資料寫入只失效受影響的查詢，不全域失效。
   背景匯入（importData）只失效該社區自己的 ["project", slug] 與
   首頁獲利率比較 ["profit-compare"]——使用者正在看別的社區頁時
   完全不受影響（該查詢未啟用、不重抓、不閃不跳不退首頁）；正在
   看同一社區或比較頁才原地合併新資料。首頁卡片在返回首頁時由
   client 補抓（在首頁等更新時有 15 秒輪詢）。
   新增/要求更新/停止/刪除影響首頁清單，失效首頁＋該社區＋比較。 */
function invalidateHomeAndProject(ctx: Ctx, slug: string) {
  ctx.invalidateQueries({
    queryKeys: [["home"], ["project", slug], ["profit-compare"]],
  });
}

async function loadPrefs(ctx: Ctx): Promise<Record<string, unknown>> {
  const rows = await ctx.db<typeof schema>().select().from(schema.uiPreferences);
  const prefs: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      prefs[r.key] = JSON.parse(r.valueJson);
    } catch {
      /* ignore corrupt pref */
    }
  }
  return prefs;
}

/* 新社區自動加入房價比較與獲利率比較勾選偏好（勾選是舊
   快照、新匯入社區沒被勾選，圖表與結果看不到；新增完即
   更新：addCommunity 建立成功當下就加入，不等查證匯入
   完成，已選縣市等篩選的計數與結果立刻納入新社區）。
   偏好已存在才加入；不存在維持首次
   進入帶入邏輯、不建立偏好。importData 只在首次匯入（status
   由非 imported 轉 imported）呼叫：使用者手動取消後，更新匯入
   不會重新加回。停止新增撤回刪除時同步移除，不留死 slug。 */
const COMPARE_SELECTION_KEYS = [
  "home-price-compare-selection",
  "home-profit-compare-selection",
  // 捷運地圖社區選擇一併自動加入（母體外社區 slug 先存著，
  // 之後有步行資料進母體即已勾選，手動取消後更新匯入不
  // 加回，同兩比較頁口徑）。
  "home-mrt-map-selection",
];
async function updateCompareSelections(
  ctx: Ctx,
  slug: string,
  add: boolean,
) {
  const db = ctx.db<typeof schema>();
  for (const key of COMPARE_SELECTION_KEYS) {
    const [row] = await db
      .select()
      .from(schema.uiPreferences)
      .where(eq(schema.uiPreferences.key, key));
    if (!row) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.valueJson);
    } catch {
      continue;
    }
    if (!Array.isArray(parsed)) continue;
    const slugs = parsed.filter(
      (v): v is string => typeof v === "string",
    );
    const next = add
      ? slugs.includes(slug)
        ? slugs
        : [...slugs, slug]
      : slugs.filter((s) => s !== slug);
    if (next.length === slugs.length && add === slugs.includes(slug))
      continue;
    await db
      .update(schema.uiPreferences)
      .set({ valueJson: JSON.stringify(next) })
      .where(eq(schema.uiPreferences.key, key));
  }
}
const addSlugToCompareSelections = (ctx: Ctx, slug: string) =>
  updateCompareSelections(ctx, slug, true);
const removeSlugFromCompareSelections = (ctx: Ctx, slug: string) =>
  updateCompareSelections(ctx, slug, false);

/* 捷運步行自動補資料：車站地理資料是 client 靜態清單
   （mrt-walk-data.ts），新社區匯入不會自己長出步行分鐘。
   importData 匯入時伺服器自動算：地址以
   ArcGIS 門牌定位（score≥90、行政區相符才採，不猜座標），
   到各車站出口以 Valhalla 行人路網沿街道算分鐘／距離
   （步速 80 公尺／分，與靜態清單同口徑），結果存
   data.mrtWalk，畫面合併靜態清單與伺服器值顯示；直線距離
   2.6 公里內才算、步行 30 分鐘內才上地圖，超出或定位失敗
   在 warnings 明示待補／超出範圍，不靜默漏掉。車站表與
   client/src/mrt-walk-data.ts WALK_STATIONS 同步（新增車站
   兩邊都要加：client 加範圍多邊形、這裡加出口座標）。 */
const MRT_WALK_STATIONS: {
  id: string;
  name: string;
  city: string;
  district: string;
  exits: { no: number; lat: number; lng: number }[];
}[] = [
  {
    id: "beitou",
    name: "北投站",
    city: "台北市",
    district: "北投區",
    exits: [
      { no: 1, lat: 25.1320345, lng: 121.4980606 },
      { no: 2, lat: 25.130682, lng: 121.499581 },
    ],
  },
  {
    id: "xinbeitou",
    name: "新北投站",
    city: "台北市",
    district: "北投區",
    exits: [{ no: 1, lat: 25.1370048, lng: 121.5034816 }],
  },
  {
    id: "yongan-market",
    name: "永安市場站",
    city: "新北市",
    district: "中和區",
    exits: [{ no: 1, lat: 25.0024203, lng: 121.5109026 }],
  },
];
type MrtWalkData = {
  lat: number;
  lng: number;
  address: string;
  matched: string;
  score: number;
  addrType: string;
  computedAt: string;
  method: string;
  walk: Record<string, { minutes: number; distanceM: number; exit: number }>;
};
function validMrtWalk(v: unknown): MrtWalkData | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Record<string, unknown>;
  if (
    typeof m["lat"] !== "number" ||
    typeof m["lng"] !== "number" ||
    typeof m["address"] !== "string" ||
    !m["walk"] ||
    typeof m["walk"] !== "object"
  )
    return null;
  return m as unknown as MrtWalkData;
}
/** 定位查詢字串：縣市＋行政區＋地址第一段（去括號說明、並列
 *  地址取第一個、去「旁」）；地址缺漏或太短回 null 不定位。 */
function mrtWalkQuery(
  city: string,
  district: string,
  address: string,
): string | null {
  const first = address
    .split(/[（(，,、／/；;]/)[0]
    ?.replace(/旁$/, "")
    .trim();
  if (!first || first.length < 3) return null;
  return `${city.trim()}${district.trim()}${first}`;
}
function straightDistanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
}
async function computeMrtWalk(
  query: string,
  district: string,
): Promise<{ mrtWalk: MrtWalkData | null; note: string }> {
  const geoUrl =
    "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?" +
    new URLSearchParams({
      f: "json",
      SingleLine: query,
      maxLocations: "3",
      outFields: "Addr_type,Match_addr,Score",
    }).toString();
  const geoRes = await fetch(geoUrl, {
    signal: AbortSignal.timeout(10000),
  });
  if (!geoRes.ok) throw new Error(`ArcGIS 定位 HTTP ${geoRes.status}`);
  const geo = (await geoRes.json()) as {
    candidates?: {
      address: string;
      score: number;
      location: { x: number; y: number };
      attributes?: { Addr_type?: string };
    }[];
  };
  const cand = geo.candidates?.[0];
  const addrType = cand?.attributes?.Addr_type ?? "";
  if (
    !cand ||
    cand.score < 90 ||
    !["PointAddress", "StreetAddress", "StreetAddressExt", "StreetName"].includes(
      addrType,
    ) ||
    !cand.address.includes(district.trim())
  ) {
    return {
      mrtWalk: null,
      note: `捷運步行待補：地址「${query}」定位信心不足（${cand ? `${cand.address} score${cand.score}` : "查無候選"}），未猜座標，社區不會出現在捷運地圖，請查證正確門牌後更新匯入`,
    };
  }
  const point = { lat: cand.location.y, lng: cand.location.x };
  const walk: MrtWalkData["walk"] = {};
  const parts: string[] = [];
  await Promise.all(
    MRT_WALK_STATIONS.map(async (st) => {
      const nearExits = st.exits.filter(
        (e) => straightDistanceM(point, e) <= 2600,
      );
      if (nearExits.length === 0) return;
      const results = await Promise.all(
        nearExits.map(async (exit) => {
          const res = await fetch("https://valhalla1.openstreetmap.de/route", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              locations: [
                { lat: exit.lat, lon: exit.lng },
                { lat: point.lat, lon: point.lng },
              ],
              costing: "pedestrian",
              units: "kilometers",
            }),
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) throw new Error(`Valhalla 路網 HTTP ${res.status}`);
          const body = (await res.json()) as {
            trip?: { summary?: { time: number; length: number } };
          };
          const summary = body.trip?.summary;
          if (!summary) throw new Error("Valhalla 路網無結果");
          return {
            exit: exit.no,
            // Valhalla 行人預設 5.1km/h＝85 公尺／分，換算步速
            // 80 公尺／分（與靜態清單同口徑）。
            minutes: Math.round(((summary.time * 85) / 80 / 60) * 10) / 10,
            distanceM: Math.round(summary.length * 1000),
          };
        }),
      );
      const best = results.reduce((a, b) => (b.minutes < a.minutes ? b : a));
      if (best.minutes <= 30) {
        walk[st.id] = best;
        parts.push(
          `到${st.name}步行 ${best.minutes} 分鐘（${best.distanceM} 公尺，出口${best.exit}）`,
        );
      }
    }),
  );
  const mrtWalk: MrtWalkData = {
    lat: Math.round(point.lat * 1e6) / 1e6,
    lng: Math.round(point.lng * 1e6) / 1e6,
    address: query,
    matched: cand.address,
    score: cand.score,
    addrType,
    computedAt: new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
    method:
      "ArcGIS 門牌定位＋OpenStreetMap 路網 Valhalla 行人模式，步速 80 公尺／分，未計等紅綠燈與站內步行",
    walk,
  };
  return {
    mrtWalk,
    note:
      parts.length > 0
        ? `捷運步行已自動計算並上捷運地圖：${parts.join("、")}（定位 ${cand.address}）`
        : `捷運步行已定位（${cand.address}）但超出目前車站步行範圍（直線 2.6 公里／步行 30 分鐘內），未上捷運地圖；之後新增鄰近車站再補算`,
  };
}

async function upsertProject(
  ctx: Ctx,
  slug: string,
  name: string,
  city: string,
  district: string,
  builder: string,
  data: Record<string, unknown>,
): Promise<number> {
  const db = ctx.db<typeof schema>();
  // 名稱/縣市/行政區/建商儲存前一律 trim（中央守門，新增/匯入
  // 都走這裡），名稱重複判斷也以 trim 後字串為準。
  slug = slug.trim();
  name = name.trim();
  city = city.trim();
  district = district.trim();
  builder = builder.trim();
  const existing = await db.select().from(schema.projects).where(eq(schema.projects.slug, slug));
  const values = {
    slug,
    name,
    city,
    district,
    builder,
    dataJson: JSON.stringify(deepTrimStrings(data)),
    updatedAt: new Date(),
  };
  if (existing[0]) {
    await db.update(schema.projects).set(values).where(eq(schema.projects.id, existing[0].id));
    return existing[0].id;
  }
  const [inserted] = await db.insert(schema.projects).values(values).returning();
  if (!inserted) throw new Error("建案寫入失敗");
  return inserted.id;
}



async function replaceMatrix(
  ctx: Ctx,
  projectId: number,
  matrix: Record<string, Record<string, string>>,
  matrixUnits?: Record<string, string[]>,
): Promise<{ cells: number; registered: number; nonexistent: number }> {
  const db = ctx.db<typeof schema>();
  const rows: (typeof schema.matrixCells.$inferInsert)[] = [];
  let registered = 0;
  let nonexistent = 0;
  for (const [building, floors] of Object.entries(matrix)) {
    const units = matrixUnits?.[building];
    if (!units) throw new Error(`未知棟別 ${building}，請提供 matrixUnits`);
    for (const [floorStr, pattern] of Object.entries(floors)) {
      const floor = Number(floorStr);
      if (!Number.isInteger(floor)) throw new Error(`樓層格式錯誤 ${floorStr}`);
      if (pattern.length !== units.length)
        throw new Error(`${building}棟 ${floor}F 矩陣欄數 ${pattern.length} 與戶別數 ${units.length} 不符`);
      [...pattern].forEach((ch, i) => {
        const unit = units[i];
        if (!unit) return;
        const status =
          ch === "●"
            ? "registered"
            : ch === "○"
              ? "unregistered"
              : ch === "-" || ch === "－" || ch === "—"
                ? "nonexistent"
                : null;
        if (!status) throw new Error(`矩陣符號無法辨識：${ch}（●已登錄/○未登錄/-無此戶）`);
        if (status === "registered") registered++;
        if (status === "nonexistent") nonexistent++;
        rows.push({ projectId, building, unit, floor, status });
      });
    }
  }
  await db.delete(schema.matrixCells).where(eq(schema.matrixCells.projectId, projectId));
  for (let i = 0; i < rows.length; i += 100) {
    await db.insert(schema.matrixCells).values(rows.slice(i, i + 100));
  }
  return { cells: rows.length, registered, nonexistent };
}

/* 車位／房屋坪正規化（匯入與既有資料修正共用，修正一律回報
   警告、不靜默改）：
   ① 無車位編碼統一為空值：無車位時
      parkingType／parkingPing／parkingPriceWan 全填 null，不再用
      「無」＋0＋0（字面稽核 housePing==areaPing 會誤報正確的
      無車位列）。無車位的語意由 housePing==areaPing 承載（總坪
      全是房屋坪）；車位未公開則 housePing 留空、車位三欄也空，
      畫面據此分「無車位」與「車位未公開」。匯入若仍送舊編碼
      （parkingType=無/無車位、或車位坪/價填 0 且無其他車位證據），
      伺服器改空值、housePing 缺值時以總坪補（無車位房屋坪即總坪），
      並在 warnings 回報筆數與戶別。
      例外：parkingType=無 但車位坪/車位價有正值（備註
      「有車位；車位類型未公開」）是有車位、
      類型未公開，只把 parkingType 清為空、保留坪/價，並警告。
      有真實車位類型但坪/價填 0：0 不是真實值，清為空（未公開）並警告。
   ② 房屋坪防呆：有車位
      時房屋坪不可能等於總坪——housePing==areaPing 且有車位是
      匯入誤把總坪填成房屋坪。車位坪已知就以總坪減車位坪推房屋坪，
      車位坪未公開就把房屋坪清為空，絕不保留等於總坪的假房屋坪；
      修正同樣回報警告。 */
interface ParkingFields {
  areaPing?: number | null;
  housePing?: number | null;
  parkingPing?: number | null;
  parkingPriceWan?: number | null;
  parkingType?: string | null;
}
type CorrectionKind = "noParkingUnified" | "parkingTypeCleared" | "zeroCleared" | "housePingFixed" | "pingDerived" | "storefrontBuilding" | "officeCategory" | "specialCategory";

/** 車位來源推導（通用多來源）：匯入明填 parkingSource 優先；
 *  未填時依備註「來源拆分」標記推導（備註寫「XX拆分」或
 *  「OOO拆分」等自訂來源代稱加拆分二字），再依逐筆來源欄
 *  （source 自由文字，取其開頭來源名）。無車位資料回 null。
 *  畫面以此標來源、不再標「估」。 */
function deriveParkingSource(t: {
  parkingSource?: string | null;
  parkingPing?: number | null;
  parkingPriceWan?: number | null;
  parkingType?: string | null;
  note?: string | null;
  source?: string | null;
}): string | null {
  const explicit = t.parkingSource?.trim();
  if (explicit) return explicit;
  const hasParking =
    (t.parkingPing != null && t.parkingPing > 0) ||
    (t.parkingPriceWan != null && t.parkingPriceWan > 0) ||
    (!!t.parkingType?.trim() &&
      t.parkingType.trim() !== "無" &&
      t.parkingType.trim() !== "無車位");
  if (!hasParking) return null;
  const note = t.note ?? "";
  const splitMatch = note.match(/([A-Za-z]{2,10}|內政部)(?:拆分|估算)/);
  if (splitMatch?.[1]) return splitMatch[1];
  const source = (t.source ?? "").trim();
  if (source.includes("內政部")) return "內政部";
  const sourceHead = source.split(/[｜|：:／/\s]/)[0]?.trim();
  return sourceHead && sourceHead.length <= 20 ? sourceHead : null;
}
interface NormalizedParking {
  housePing: number | null;
  parkingPing: number | null;
  parkingPriceWan: number | null;
  parkingType: string | null;
  corrections: CorrectionKind[];
}
function normalizeParking(t: ParkingFields): NormalizedParking {
  const corrections: CorrectionKind[] = [];
  const area = t.areaPing ?? null;
  let house = t.housePing ?? null;
  let ping = t.parkingPing ?? null;
  let price = t.parkingPriceWan ?? null;
  const rawType = typeof t.parkingType === "string" ? t.parkingType.trim() : null;
  const typeMarker = rawType === "無" || rawType === "無車位";
  let type = rawType && !typeMarker ? rawType : null;
  const hasPositive = (ping != null && ping > 0) || (price != null && price > 0);
  const zeroMarker = ping === 0 || price === 0 || (ping != null && ping < 0) || (price != null && price < 0);

  if (typeMarker && hasPositive) {
    // 有車位、類型未公開：只清類型，坪/價保留。
    corrections.push("parkingTypeCleared");
  } else if (typeMarker || (zeroMarker && !type && !hasPositive)) {
    // 明確無車位（舊編碼）：三欄統一空值，房屋坪=總坪承載語意。
    corrections.push("noParkingUnified");
    ping = null;
    price = null;
    type = null;
    if (house == null && area != null) house = area;
  }
  if ((ping != null && ping <= 0) || (price != null && price <= 0)) {
    // 有車位證據但坪/價填 0（或負值）：0 不是真實值，清為未公開。
    if (ping != null && ping <= 0) ping = null;
    if (price != null && price <= 0) price = null;
    if (!corrections.includes("noParkingUnified")) corrections.push("zeroCleared");
  }
  if (rawType === "" && !corrections.length) corrections.push("zeroCleared");

  const hasParking = (price != null && price > 0) || (ping != null && ping > 0) || !!type;
  if (house != null && area != null && hasParking && Math.abs(house - area) <= 0.005) {
    house =
      ping != null && ping > 0 && ping < area
        ? Math.round((area - ping) * 100) / 100
        : null;
    corrections.push("housePingFixed");
  }
  // ③ 坪數互推補齊：總坪與車位坪已知、
  // 房屋坪缺值時以總坪減車位坪補；總坪與房屋坪已知、有車位證據
  // 但車位坪缺值時以總坪減房屋坪補。不推算車位價、不猜有無車位。
  if (house == null && area != null && ping != null && ping > 0 && ping < area) {
    house = Math.round((area - ping) * 100) / 100;
    corrections.push("pingDerived");
  } else if (
    ping == null &&
    area != null &&
    house != null &&
    hasParking &&
    area - house > 0.005
  ) {
    ping = Math.round((area - house) * 100) / 100;
    corrections.push("pingDerived");
  }
  return { housePing: house, parkingPing: ping, parkingPriceWan: price, parkingType: type, corrections };
}

const CORRECTION_LABEL: Record<CorrectionKind, string> = {
  noParkingUnified:
    "無車位編碼已統一為空值（parkingType／車位坪／車位價改 null，房屋坪=總坪表示無車位；下次匯入無車位請直接填空值，不要填「無」或 0）",
  parkingTypeCleared:
    "parkingType 填「無」但車位坪/車位價有值，視為有車位、類型未公開，已把 parkingType 清為空、保留車位坪/價",
  zeroCleared: "車位坪/車位價填 0 或空字串不是真實值，已清為空（未公開）",
  housePingFixed:
    "房屋坪防呆修正（housePing==areaPing 且有車位，疑誤把總坪填成房屋坪：車位坪已知以總坪減車位坪推房屋坪、未公開清為空）",
  pingDerived:
    "坪數互推補齊（總坪與車位坪已知補房屋坪，或總坪與房屋坪已知且有車位補車位坪；不推算車位價）",
  storefrontBuilding:
    "店面欄位標示修正（多棟社區店面 Sxx 是欄位、不是棟別：building 已由 Sxx 改為「店面」、unit 保留 Sxx，銷售表棟別切換只列住家棟別，店面併為一組欄位）",
  officeCategory:
    "事務所類別修正（一般事務所／辦公室不得借用店面類別：category 已改為 office，畫面標「事務所」、不計入住家統計/均價/轉手；下次匯入主要用途一般事務所請直接填 category=office，真正店面填 storefront 且樓層為1樓或店面欄）",
  specialCategory:
    "特殊交易類別修正（備註明寫親友/員工/共有人特殊關係或債權債務/債務抵償，但 category 漏標 general：已改為 special，不計入住家統計/均價/轉手與房價比較；下次匯入特殊交易請直接填 category=special。更名登記（關係夫妻）為原購屋更名、不在此列）",
};
/** 特殊交易備註判定（內政部備註「受債權債務關係影響或
 *  債務抵償」但 category 漏標 general，會進房價比較單價
 *  最低候選）：備註/來源明寫特殊關係或債權
 *  債務者一律 special。更名登記（關係夫妻/母女）是原購屋
 *  更名、價格為市價，不標特殊。 */
const SPECIAL_NOTE_KEYWORDS = [
  "親友、員工、共有人或其他特殊關係",
  "受債權債務關係影響",
  "債務抵償",
  "債權債務",
];
function shouldBeSpecial(t: {
  category?: string | null;
  note?: string | null;
  source?: string | null;
}): boolean {
  if ((t.category ?? "general") !== "general") return false;
  const text = `${t.note ?? ""} ${t.source ?? ""}`;
  return SPECIAL_NOTE_KEYWORDS.some((k) => text.includes(k));
}
/** 多棟社區店面偽棟別：building==unit 且為 S＋數字（如
 *  S01~S11、S1~S4）——那是店面欄位代碼、不是棟別，畫面會把
 *  每間店面做成一個棟別切換。統一改 building=「店面」、unit 保留
 *  Sxx；單棟社區 S1/S2 是戶別欄（columnMode）不適用此修正。 */
function isStorefrontPseudoBuilding(building: string, unit: string): boolean {
  return building === unit && /^S\d+$/i.test(building.trim());
}
/** 店面戶別欄（S1/S01 等代碼或「店面」欄）：這類戶別即使樓層不是
 *  1 樓（如店面 S 棟 2F）仍是真正店面，維持 category=storefront。 */
function isStorefrontUnit(building: string, unit: string): boolean {
  return (
    building.trim() === "店面" ||
    /^S\d+$/i.test(unit.trim()) ||
    unit.includes("店面")
  );
}
/** 一般事務所／辦公室判定（高樓層主要用途一般事務所若
 *  匯入借用 category=storefront，畫面會把店面/一樓放到
 *  高樓層）：主要用途一般事務所一律 office；備註/
 *  來源寫辦公室者亦 office；category=storefront 但樓層>1 且非
 *  店面欄者視為誤標改 office。真正店面維持 storefront：1 樓店面
 *  （含一至二樓店舖、備註用途店舖/辦公室者）與店面欄戶別
 *  （S 欄，如店面 S 棟 2F）不改。 */
function shouldBeOffice(t: {
  building: string;
  unit: string;
  floor: number;
  category?: string | null;
  note?: string | null;
  source?: string | null;
}): boolean {
  const category = t.category ?? "general";
  if (category === "office") return false;
  const text = `${t.note ?? ""} ${t.source ?? ""}`;
  if (text.includes("一般事務所")) return true;
  const trueStorefront =
    category === "storefront" &&
    (t.floor <= 1 || isStorefrontUnit(t.building, t.unit));
  if (trueStorefront) return false;
  if (text.includes("辦公室")) return true;
  return category === "storefront" && t.floor > 1;
}
/** 把逐筆修正彙總成警告：每類一條，附筆數與前 5 個戶別，不逐筆洗版。 */
function correctionWarnings(
  items: { label: string; corrections: CorrectionKind[] }[],
): string[] {
  const byKind = new Map<CorrectionKind, string[]>();
  for (const item of items) {
    for (const kind of item.corrections) {
      byKind.set(kind, [...(byKind.get(kind) ?? []), item.label]);
    }
  }
  return [...byKind.entries()].map(([kind, labels]) => {
    const shown = labels.slice(0, 5).join("、");
    const more = labels.length > 5 ? `等 ${labels.length} 筆` : `共 ${labels.length} 筆`;
    return `${CORRECTION_LABEL[kind]}：${shown}${labels.length > 5 ? " " : "，"}${more}`;
  });
}

/** 多棟銷售表矩陣的店面偽棟別合併：matrix 以 S01、S02… 各自一棟
 *  送入時（每棟只有同名一欄、1F 一格），合併成 building=「店面」
 *  一組、欄位 S01… 依序排列，與明細 building=店面 對齊；住家棟別
 *  （如 A棟12欄、B棟8欄）不動。回傳合併的店面欄位清單供警告。 */
function mergeStorefrontMatrix(
  matrix: Record<string, Record<string, string>>,
  matrixUnits?: Record<string, string[]>,
): {
  matrix: Record<string, Record<string, string>>;
  matrixUnits?: Record<string, string[]>;
  merged: string[];
} {
  const pseudo = Object.keys(matrix).filter((b) => {
    const units = matrixUnits?.[b];
    return /^S\d+$/i.test(b) && (!units || (units.length === 1 && units[0] === b));
  });
  if (pseudo.length === 0) return { matrix, matrixUnits, merged: [] };
  const existingUnits = matrixUnits?.["店面"] ?? [];
  const units = [...new Set([...existingUnits, ...pseudo])].sort((a, b) =>
    a.localeCompare(b, "zh-TW", { numeric: true }),
  );
  const floors = new Set<string>([
    ...Object.keys(matrix["店面"] ?? {}),
    ...pseudo.flatMap((b) => Object.keys(matrix[b] ?? {})),
  ]);
  const storefrontFloors: Record<string, string> = {};
  for (const floor of floors) {
    storefrontFloors[floor] = units
      .map((u) => {
        if (pseudo.includes(u)) return [...(matrix[u]?.[floor] ?? "-")][0] ?? "-";
        const idx = existingUnits.indexOf(u);
        return idx >= 0 ? ([...(matrix["店面"]?.[floor] ?? "")][idx] ?? "-") : "-";
      })
      .join("");
  }
  const nextMatrix: Record<string, Record<string, string>> = { ...matrix, "店面": storefrontFloors };
  for (const b of pseudo) delete nextMatrix[b];
  const nextUnits: Record<string, string[]> = { ...(matrixUnits ?? {}), "店面": units };
  for (const b of pseudo) delete nextUnits[b];
  return { matrix: nextMatrix, matrixUnits: nextUnits, merged: pseudo };
}

async function upsertTransactions(
  ctx: Ctx,
  projectId: number,
  txs: z.infer<typeof txSchema>[],
  replaceAll: boolean,
  buildingStructure?: string,
): Promise<{ inserted: number; updated: number; total: number; warnings: string[] }> {
  const db = ctx.db<typeof schema>();
  if (replaceAll) {
    await db.delete(schema.transactions).where(eq(schema.transactions.projectId, projectId));
  }
  const existing = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.projectId, projectId));
  // 去重 key 對店面偽棟別正規化：舊資料 building=S01 與修正後
  // building=店面 是同一筆，不得重複插入。
  const keyOf = (t: { building: string; unit: string; floor: number; tradeDate: string; totalPriceWan: number }) =>
    `${isStorefrontPseudoBuilding(t.building, t.unit) ? "店面" : t.building}|${t.unit}|${t.floor}|${t.tradeDate}|${t.totalPriceWan}`;
  const byKey = new Map(existing.map((r) => [keyOf(r), r.id]));
  let inserted = 0;
  let updated = 0;
  const corrected: { label: string; corrections: CorrectionKind[] }[] = [];
  for (const t of txs) {
    const parking = normalizeParking(t);
    const corrections = [...parking.corrections];
    const fixStorefront =
      buildingStructure === "multi" &&
      (t.category ?? "general") === "storefront" &&
      isStorefrontPseudoBuilding(t.building, t.unit);
    if (fixStorefront) corrections.push("storefrontBuilding");
    const fixOffice = shouldBeOffice(t);
    if (fixOffice) corrections.push("officeCategory");
    const fixSpecial = !fixOffice && shouldBeSpecial(t);
    if (fixSpecial) corrections.push("specialCategory");
    if (corrections.length > 0) {
      corrected.push({
        label: `${t.building === t.unit ? t.unit : `${t.building}${t.unit}`}-${t.floor}F`,
        corrections,
      });
    }
    const values = {
      projectId,
      building: fixStorefront ? "店面" : t.building,
      unit: t.unit,
      floor: t.floor,
      totalFloors: t.totalFloors ?? null,
      rooms: t.rooms ?? null,
      halls: t.halls ?? null,
      baths: t.baths ?? null,
      areaPing: t.areaPing ?? null,
      housePing: parking.housePing,
      parkingPing: parking.parkingPing,
      parkingPriceWan: parking.parkingPriceWan,
      parkingType: parking.parkingType,
      parkingSource: deriveParkingSource({
        ...t,
        parkingPing: parking.parkingPing,
        parkingPriceWan: parking.parkingPriceWan,
        parkingType: parking.parkingType,
      }),
      parkingAltJson: t.parkingAlt ? JSON.stringify(t.parkingAlt) : null,
      totalPriceWan: t.totalPriceWan,
      unitPriceWan: t.unitPriceWan ?? null,
      landPing: t.landPing ?? null,
      tradeDate: t.tradeDate,
      source: t.source,
      note: t.note ?? "",
      category: fixOffice ? "office" : fixSpecial ? "special" : (t.category ?? "general"),
    };
    const id = byKey.get(keyOf(t));
    if (id != null) {
      await db.update(schema.transactions).set(values).where(eq(schema.transactions.id, id));
      updated++;
    } else {
      await db.insert(schema.transactions).values(values);
      inserted++;
    }
  }
  const all = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.projectId, projectId));
  return { inserted, updated, total: all.length, warnings: correctionWarnings(corrected) };
}

function updateState(
  data: Record<string, unknown>,
  importedCount: number,
): { status: string; updateRequested: boolean; updateRequestedAt: string | null } {
  const updateRequested = data["updateRequested"] === true;
  const rawAt = data["updateRequestedAt"];
  const updateRequestedAt = typeof rawAt === "string" && rawAt ? rawAt : null;
  const base =
    typeof data["status"] === "string" && data["status"]
      ? (data["status"] as string)
      : importedCount > 0
        ? "imported"
        : "pending";
  return {
    status: updateRequested ? "updating" : base,
    updateRequested,
    updateRequestedAt: updateRequested ? updateRequestedAt : null,
  };
}


/* 來源摘要欄位檢查（v1.0.5）：UI「資料來源」卡與「來源與
   差異」只在 status="verified" 時顯示 count／
   avgUnitPriceWan／minUnitPriceWan／maxUnitPriceWan／
   queriedAt；status 缺漏或非 verified 一律顯示待查證，
   note 裡寫了筆數也不會被讀出來。文件範例過去只列
   source／count／url／note，查證完成卻沒填 status 與均價
   欄位名，畫面整排待查證。本檢查只回 warnings、不擋匯入，
   舊資料仍可顯示；缺哪欄逐列明列，查證端照 warnings 補齊
   再匯入一次即可。完整範例見 docs/IMPORT.md
   sourceSummaries 節。 */
function sourceSummaryWarnings(data: Record<string, unknown>): string[] {
  const warnings: string[] = [];
  const raw = data["sourceSummaries"];
  if (raw == null) return warnings;
  if (!Array.isArray(raw)) {
    warnings.push(
      "sourceSummaries 須為陣列 [{source, status, count, avgUnitPriceWan, minUnitPriceWan, maxUnitPriceWan, queriedAt, url, note}]，目前不是陣列，資料來源卡無法顯示筆數與均價",
    );
    return warnings;
  }
  const wrongKeys: Record<string, string> = {
    avg: "avgUnitPriceWan",
    avgPrice: "avgUnitPriceWan",
    averageUnitPrice: "avgUnitPriceWan",
    averageUnitPriceWan: "avgUnitPriceWan",
    unitPriceAvgWan: "avgUnitPriceWan",
    counts: "count",
    totalCount: "count",
    transactionCount: "count",
    queryDate: "queriedAt",
    checkedAt: "queriedAt",
  };
  raw.forEach((row, i) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      warnings.push(`sourceSummaries[${i}] 不是物件，資料來源卡無法顯示這一列`);
      return;
    }
    const r = row as Record<string, unknown>;
    const label =
      typeof r["source"] === "string" && r["source"].trim()
        ? `「${r["source"].trim()}」`
        : `sourceSummaries[${i}]`;
    if (typeof r["source"] !== "string" || !r["source"].trim())
      warnings.push(`${label} 缺 source（來源名稱），資料來源卡標題會空白`);
    for (const [wrong, right] of Object.entries(wrongKeys)) {
      if (wrong in r && !(right in r))
        warnings.push(
          `${label} 用了欄位名 ${wrong}，UI 只讀 ${right}，請改名為 ${right} 才會顯示`,
        );
    }
    const status = r["status"];
    const count = r["count"];
    const avg = r["avgUnitPriceWan"];
    const note = typeof r["note"] === "string" ? r["note"] : "";
    const noteHasCount = /\d[\d,]*\s*筆/.test(note);
    if (status !== "verified" && status !== "pending") {
      warnings.push(
        `${label} 缺 status 或值不是 verified／pending（目前 ${status == null ? "未填" : JSON.stringify(status)}）：UI 只認 status="verified" 才顯示筆數與均價，查證完成必須填 "verified"，未查證填 "pending"`,
      );
    }
    if (status === "pending" && (typeof count === "number" || typeof avg === "number" || noteHasCount)) {
      warnings.push(
        `${label} status="pending" 但已帶筆數／均價${noteHasCount ? "（note 裡也寫了筆數）" : ""}，畫面仍顯示「待查證，尚無筆數與均價」；查證完成請改 status="verified" 並補齊 count、avgUnitPriceWan、queriedAt`,
      );
    }
    if (status === "verified") {
      const missing: string[] = [];
      if (typeof count !== "number" || !Number.isFinite(count) || count < 0)
        missing.push("count（筆數，數字）");
      if (
        typeof count === "number" &&
        count > 0 &&
        (typeof avg !== "number" || !Number.isFinite(avg) || avg <= 0)
      )
        missing.push("avgUnitPriceWan（均價，萬/坪，數字）");
      const queriedAt = r["queriedAt"];
      if (
        typeof queriedAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(queriedAt.trim())
      )
        missing.push("queriedAt（查詢日期，YYYY-MM-DD）");
      if (missing.length > 0)
        warnings.push(
          `${label} status="verified" 但缺 ${missing.join("、")}，資料來源卡該欄不會顯示，請補齊後再匯入`,
        );
      const hasMin = typeof r["minUnitPriceWan"] === "number";
      const hasMax = typeof r["maxUnitPriceWan"] === "number";
      if (hasMin !== hasMax)
        warnings.push(
          `${label} minUnitPriceWan／maxUnitPriceWan 只填了一個，單價範圍須兩欄都填才顯示`,
        );
    }
  });
  return warnings;
}

/* importData 匯入邏輯：取消守門、別名／查核保護、銷售表
   對帳、車位正規化、首次匯入自動勾選與失效查詢都只維護
   一處。 */
type ImportDataArgs = {
  slug: string;
  name: string;
  city: string;
  district: string;
  builder: string;
  data: Record<string, unknown>;
  matrix?: Record<string, Record<string, string>>;
  matrixUnits?: Record<string, string[]>;
  transactions?: z.infer<typeof txSchema>[];
  replaceTransactions: boolean;
  expectedRegistered?: number;
  expectedUpdateRequestedAt?: string;
};
type ImportDataResult = {
  ok: boolean;
  cancelled: boolean;
  cells: number;
  registeredCells: number;
  nonexistentCells: number;
  inserted: number;
  updated: number;
  totalTransactions: number;
  warnings: string[];
};
async function runImportData(
  ctx: Ctx,
  args: ImportDataArgs,
): Promise<ImportDataResult> {
  const warnings: string[] = [];
  const db = ctx.db<typeof schema>();
  const [existingProj] = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.slug, args.slug));
  const existingData = existingProj
    ? (JSON.parse(existingProj.dataJson) as Record<string, unknown>)
    : {};
  // 取消守門：背景查證匯入須帶撿起時記下的 updateRequestedAt；
  // 使用者已按停止（旗標清除或要求時間已換）就拒絕匯入、不寫任何
  // 資料，保留原資料不被半成品覆蓋，呼叫端不要跳成功通知。
  if (args.expectedUpdateRequestedAt != null) {
    const stillRequested =
      existingData["updateRequested"] === true &&
      existingData["updateRequestedAt"] === args.expectedUpdateRequestedAt &&
      existingData["updateCancelledFor"] !== args.expectedUpdateRequestedAt;
    if (!stillRequested) {
      return {
        ok: false,
        cancelled: true,
        cells: 0,
        registeredCells: 0,
        nonexistentCells: 0,
        inserted: 0,
        updated: 0,
        totalTransactions: 0,
        warnings: ["更新已被使用者停止，未匯入，保留原資料"],
      };
    }
  }
  const data: Record<string, unknown> = deepTrimStrings({
    ...existingData,
    ...args.data,
  });
  // 生活圈匯入帶入：有值就更新（去空白）；未帶或帶空字串時
  // 保留既有值不清除，避免例行匯入把已查證生活圈洗掉。
  const incomingLifeCircle = args.data["lifeCircle"];
  if (incomingLifeCircle != null && typeof incomingLifeCircle !== "string") {
    throw new Error("lifeCircle 須為生活圈名稱字串（如竹東榮總生活圈），查不到留空待查證");
  }
  if (typeof incomingLifeCircle === "string" && incomingLifeCircle.trim()) {
    if (incomingLifeCircle.trim().length > 40) {
      throw new Error("lifeCircle 生活圈名稱過長，請填生活圈名稱本身");
    }
    data["lifeCircle"] = incomingLifeCircle.trim();
  } else if (
    typeof existingData["lifeCircle"] === "string" &&
    existingData["lifeCircle"].trim()
  ) {
    data["lifeCircle"] = existingData["lifeCircle"];
    if (args.data["lifeCircleSource"] == null && existingData["lifeCircleSource"] != null) {
      data["lifeCircleSource"] = existingData["lifeCircleSource"];
    }
  }
  // 查詢別名匯入保護：未帶 aliases 時 spread 已保留既有值；
  // 帶空值/無效值不得清除既有別名（例行匯入常整包覆蓋 data，
  // 別名是使用者填的查詢設定、不能被洗掉），帶有效值才
  // 正規化後更新（查證發現新別名可在此補上）。
  const existingAliases = parseStoredAliases(
    existingData["aliases"],
    args.name,
  );
  if ("aliases" in args.data) {
    const incomingAliases = parseStoredAliases(
      args.data["aliases"],
      args.name,
    );
    if (incomingAliases) {
      data["aliases"] = incomingAliases;
    } else if (existingAliases) {
      data["aliases"] = existingAliases;
      warnings.push(
        "匯入帶的 aliases 為空或無效，已保留既有查詢別名不清除；要修改別名請帶有效 aliases 或用 updateAliases",
      );
    } else {
      delete data["aliases"];
    }
  } else if (existingAliases) {
    data["aliases"] = existingAliases;
  }
  // 資料查核匯入保護與降級：帶有效 verification 才正規化更新
  // （查核工作逐案驗證後寫入）；未帶或帶空值保留既有查核紀錄
  // 不清除。未同時帶新 verification、但這次匯入帶新明細／銷售表
  // 或基本資訊欄位有變動時，既有查核自動降 partial：受影響項目
  // 改回未完成、note 註明需複查項目並回 warnings，下次查核只
  // 補這些、不重查已完成項目。只改差異說明／來源摘要等文字
  // 小修不在變動清單內、不降級。
  const existingVerification = normalizeVerification(
    existingData["verification"],
    [],
  );
  if ("verification" in args.data) {
    const incomingVerification = normalizeVerification(
      args.data["verification"],
      warnings,
    );
    if (incomingVerification) {
      data["verification"] = incomingVerification;
    } else if (existingVerification) {
      data["verification"] = existingVerification;
      warnings.push(
        "匯入帶的 verification 為空或無效，已保留既有資料查核紀錄不清除；要更新查核請帶有效 verification",
      );
    } else {
      delete data["verification"];
    }
  } else if (existingVerification) {
    const basicInfoKeys = [
      "address",
      "totalUnits",
      "unitBreakdown",
      "layoutTotals",
      "propertyType",
      "completion",
      "publicRatio",
      "managementFee",
      "structure",
      "totalFloors",
      "siteAreaPing",
      "layouts",
      "parkingType",
      "parkingCount",
      "architect",
      "salesAgent",
      "lifeCircle",
      "zoning",
    ];
    const changedBasic = basicInfoKeys.filter(
      (k) =>
        k in args.data &&
        JSON.stringify(args.data[k]) !== JSON.stringify(existingData[k]),
    );
    const recheck = new Set<string>();
    if (args.transactions && args.transactions.length > 0) {
      recheck.add("transactions");
      recheck.add("specialTransactions");
    }
    if (args.matrix) {
      recheck.add("salesMatrix");
      recheck.add("buildingStructure");
    }
    if (
      "buildingStructure" in args.data &&
      args.data["buildingStructure"] !== existingData["buildingStructure"]
    )
      recheck.add("buildingStructure");
    if (
      "buildingCount" in args.data &&
      args.data["buildingCount"] !== existingData["buildingCount"]
    )
      recheck.add("buildingStructure");
    if (changedBasic.length > 0) recheck.add("basicInfo");
    if (
      "schoolDistrict" in args.data &&
      JSON.stringify(args.data["schoolDistrict"]) !==
        JSON.stringify(existingData["schoolDistrict"])
    )
      recheck.add("schoolDistrict");
    if (
      ("completion" in args.data &&
        args.data["completion"] !== existingData["completion"]) ||
      ("propertyType" in args.data &&
        args.data["propertyType"] !== existingData["propertyType"])
    )
      recheck.add("ageBasis");
    const affected = [...recheck].filter(
      (k) => existingVerification.items[k] === true,
    );
    if (affected.length > 0) {
      const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Taipei",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      const labels = affected
        .map((k) => VERIFICATION_ITEM_LABELS[k] ?? k)
        .join("、");
      const downgradeNote = `資料已更新（${today}），需複查：${labels}`;
      data["verification"] = {
        ...existingVerification,
        status: "partial",
        items: {
          ...existingVerification.items,
          ...Object.fromEntries(affected.map((k) => [k, false])),
        },
        note: existingVerification.note.includes(downgradeNote)
          ? existingVerification.note
          : [existingVerification.note, downgradeNote]
              .filter(Boolean)
              .join("\n"),
      };
      warnings.push(
        `資料查核已降為待補：這次匯入更動了已查核項目（${labels}），需複查後再寫入 verification；未受影響的已查核項目保留、不必重查`,
      );
    } else {
      data["verification"] = existingVerification;
    }
  }
  // 來源摘要缺欄檢查：這次匯入帶 sourceSummaries、或帶新
  // 明細／銷售表時檢查最終存入的摘要，缺 status／count／
  // avgUnitPriceWan／queriedAt 逐列回 warnings（不擋匯入）。
  if (
    "sourceSummaries" in args.data ||
    (args.transactions && args.transactions.length > 0) ||
    args.matrix
  ) {
    if (data["sourceSummaries"] == null) {
      warnings.push(
        "未帶 sourceSummaries：社區頁「資料來源」卡只會顯示待查證。請逐來源補 [{source, status:\"verified\", count, avgUnitPriceWan, minUnitPriceWan, maxUnitPriceWan, queriedAt, url, note}]（範例見 docs/IMPORT.md）",
      );
    } else {
      warnings.push(...sourceSummaryWarnings(data));
    }
  }
  const bs = data["buildingStructure"];
  if (bs != null && bs !== "multi" && bs !== "single" && bs !== "unknown") {
    throw new Error("buildingStructure 須為 multi（多棟）、single（單棟）或 unknown（待確認）");
  }
  const bc = data["buildingCount"];
  if (bc != null && (!Number.isInteger(bc) || (bc as number) < 1)) {
    throw new Error("buildingCount 須為正整數棟數");
  }
  if ((args.transactions?.length || args.matrix) && bs == null) {
    warnings.push(
      "未標 buildingStructure（multi 多棟/single 單棟/unknown 待確認），畫面暫以待確認處理、不標棟別；請依建案棟數與銷售表結構判定後補上",
    );
    data["buildingStructure"] = "unknown";
  }
  if (bs === "single" && args.transactions?.some((t) => t.unit !== t.building)) {
    warnings.push("buildingStructure=single 但有明細 unit 與 building 不同，單棟戶別應兩欄都填戶別字母，請確認是否其實為多棟");
  }
  if (
    bs === "multi" &&
    args.transactions?.length &&
    args.transactions.every(
      (t) =>
        t.unit === t.building &&
        !((t.category ?? "general") === "storefront" && isStorefrontPseudoBuilding(t.building, t.unit)),
    )
  ) {
    warnings.push("buildingStructure=multi 且明細 unit 全等於 building：視為多棟門牌欄呈現（各欄棟別歸屬未取得），銷售表整表以門牌欄呈現不逐欄切棟；請確認 buildingCount 已填，棟別歸屬若已知應改 building=棟別、unit=戶型編號");
  }
  // 多棟店面偽棟別合併：店面欄位
  // 不是棟別，矩陣 Sxx 各自一棟時合併成「店面」一組欄位並警告；
  // 明細同類編碼在 upsertTransactions 修正並警告。
  // 銷售表棟別/戶別/樓層鍵與圖樣字串儲存前 trim。
  let matrix = args.matrix
    ? Object.fromEntries(
        Object.entries(args.matrix).map(([building, floors]) => [
          building.trim(),
          Object.fromEntries(
            Object.entries(floors).map(([floor, pattern]) => [
              floor.trim(),
              pattern.trim(),
            ]),
          ),
        ]),
      )
    : args.matrix;
  let matrixUnits = args.matrixUnits
    ? Object.fromEntries(
        Object.entries(args.matrixUnits).map(([building, units]) => [
          building.trim(),
          units.map((u) => u.trim()).filter(Boolean),
        ]),
      )
    : args.matrixUnits;
  if (bs === "multi" && matrix) {
    const merged = mergeStorefrontMatrix(matrix, matrixUnits);
    if (merged.merged.length > 0) {
      matrix = merged.matrix;
      matrixUnits = merged.matrixUnits;
      warnings.push(
        `店面欄位標示修正：銷售表 ${merged.merged.join("、")} 是店面欄位、不是棟別，已合併為「店面」一組欄位（棟別切換只列住家棟別，欄位標示對齊來源）`,
      );
    }
  }
  // 匯入完成即清除「已要求更新／查證中」標記，狀態回到已匯入。
  data["updateRequested"] = false;
  data["updateRequestedAt"] = null;
  delete data["updateCancelledAt"];
  delete data["updateCancelledFor"];
  if (
    (args.transactions && args.transactions.length > 0) ||
    matrix
  ) {
    data["status"] = "imported";
    if (args.data["queriedAt"] == null) {
      data["queriedAt"] = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Taipei",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    }
  }
  /* 捷運步行自動補資料（見 computeMrtWalk）：
     既有 mrtWalk 不被空值洗掉；地址有變或尚無步行資料、且
     縣市有捷運站時自動定位＋算步行存 data.mrtWalk，結果或
     待補原因一律回 warnings，匯入端看得到有沒有上地圖。
     定位／路網服務失敗不擋匯入，警告明示待補、下次更新
     匯入再試。 */
  const existingMrtWalk = validMrtWalk(existingData["mrtWalk"]);
  if (!validMrtWalk(data["mrtWalk"]) && existingMrtWalk) {
    data["mrtWalk"] = existingMrtWalk;
    if ("mrtWalk" in args.data)
      warnings.push("匯入帶的 mrtWalk 為空或無效，已保留既有捷運步行資料不清除");
  }
  const mrtAddress =
    typeof data["address"] === "string" ? data["address"] : "";
  const mrtQuery = mrtWalkQuery(args.city, args.district, mrtAddress);
  const currentMrtWalk = validMrtWalk(data["mrtWalk"]);
  if (
    mrtQuery &&
    MRT_WALK_STATIONS.some((st) => st.city === args.city.trim()) &&
    (!currentMrtWalk || currentMrtWalk.address !== mrtQuery)
  ) {
    try {
      const { mrtWalk, note } = await computeMrtWalk(mrtQuery, args.district);
      if (mrtWalk) data["mrtWalk"] = mrtWalk;
      warnings.push(note);
    } catch (e) {
      warnings.push(
        `捷運步行自動計算失敗（${e instanceof Error ? e.message : "定位／路網服務無回應"}），社區資料照常匯入、捷運地圖待補，下次更新匯入會再試`,
      );
    }
  }
  const projectId = await upsertProject(
    ctx,
    args.slug,
    args.name,
    args.city,
    args.district,
    args.builder,
    data,
  );
  let cells = 0;
  let registeredCells = 0;
  let nonexistentCells = 0;
  if (matrix) {
    const r = await replaceMatrix(ctx, projectId, matrix, matrixUnits);
    cells = r.cells;
    registeredCells = r.registered;
    nonexistentCells = r.nonexistent;
    if (args.expectedRegistered != null && registeredCells !== args.expectedRegistered) {
      warnings.push(
        `矩陣已登錄 ${registeredCells} 格，與預期 ${args.expectedRegistered} 筆不一致`,
      );
    }
    // 銷售表對帳：格數大於住家總戶時多出格為無此戶，不得算未登錄。
    const breakdown = data["unitBreakdown"] as
      | { residential?: unknown; storefront?: unknown; office?: unknown }
      | undefined;
    const residential =
      typeof breakdown?.residential === "number" ? breakdown.residential : null;
    const storefront =
      typeof breakdown?.storefront === "number" ? breakdown.storefront : null;
    const office =
      typeof breakdown?.office === "number" ? breakdown.office : 0;
    const totalUnits =
      typeof data["totalUnits"] === "number" ? data["totalUnits"] : null;
    if (
      residential != null &&
      storefront != null &&
      totalUnits != null &&
      residential + storefront + office !== totalUnits
    ) {
      warnings.push(
        `unitBreakdown 住家 ${residential}＋店面 ${storefront}${office > 0 ? `＋一般事務所 ${office}` : ""} 與總戶數 ${totalUnits} 對不起來，請查證拆分`,
      );
    }
    // 一樓店面規則：一樓只計店面間數，1F住家欄位未登錄格視為
    // 無此戶（住家欄位格數多於店面間數時），對帳先扣除再算
    // 位置未知的無此戶格，勿把1F住家欄位格算進未登錄。
    // 一樓住家與店面並存例外（住家含1F住家、格數＝住家＋店面）：格數不超過住家＋店面時1F住家格
    // 是真實戶數，不套用扣除、不警告。
    let firstFloorRuleCells = 0;
    if (
      storefront != null &&
      storefront > 0 &&
      matrix &&
      !(residential != null && cells - nonexistentCells <= residential + storefront)
    ) {
      const unitsOf = (building: string) =>
        matrixUnits?.[building] ?? [];
      const columnFloors = new Map<string, Set<number>>();
      for (const [building, floors] of Object.entries(matrix)) {
        for (const floorStr of Object.keys(floors)) {
          for (const unit of unitsOf(building)) {
            const key = `${building}|${unit}`;
            const set = columnFloors.get(key) ?? new Set<number>();
            set.add(Number(floorStr));
            columnFloors.set(key, set);
          }
        }
      }
      const residential1F: string[] = [];
      for (const [building, floors] of Object.entries(matrix)) {
        const pattern = floors["1"];
        if (!pattern) continue;
        [...pattern].forEach((ch, i) => {
          const unit = unitsOf(building)[i];
          if (!unit) return;
          const colFloors = columnFloors.get(`${building}|${unit}`);
          const dedicated =
            colFloors != null && colFloors.size === 1 && colFloors.has(1);
          if (!dedicated) residential1F.push(ch);
        });
      }
      if (residential1F.length > storefront) {
        firstFloorRuleCells = residential1F.filter((ch) => ch === "○").length;
        if (firstFloorRuleCells > 0) {
          warnings.push(
            `一樓店面共 ${storefront} 間，一樓只計店面戶數；銷售表1F住家欄位未登錄格 ${firstFloorRuleCells} 格依規則視為無此戶、不算未登錄，1F列只顯示店面格、其餘欄無此戶（店面格請以專屬店面欄或 category=storefront 標示）`,
          );
        }
      }
    }
    // 表內專屬店面欄格數（整欄只有1F有格、其餘樓層「-」或無列，
    // 如每棟S1/S2店面格）：格數超出住家總戶的部分先扣店面格，
    // 不得把店面格誤算無此戶。
    let storefrontCellsInMatrix = 0;
    {
      const unitsOf = (building: string) =>
        matrixUnits?.[building] ?? [];
      for (const [building, floors] of Object.entries(matrix)) {
        unitsOf(building).forEach((_unit, i) => {
          const chars = Object.entries(floors).map(
            ([floorStr, pattern]) =>
              [Number(floorStr), [...pattern][i] ?? "-"] as const,
          );
          const dedicated = chars.every(
            ([floor, ch]) => floor === 1 || ch === "-" || ch === "－" || ch === "—",
          );
          const firstFloorChar = chars.find(([floor]) => floor === 1)?.[1];
          if (
            dedicated &&
            firstFloorChar &&
            firstFloorChar !== "-" &&
            firstFloorChar !== "－" &&
            firstFloorChar !== "—"
          )
            storefrontCellsInMatrix++;
        });
      }
    }
    if (
      residential != null &&
      cells -
        nonexistentCells -
        firstFloorRuleCells -
        storefrontCellsInMatrix >
        residential
    ) {
      const phantom =
        cells -
        nonexistentCells -
        firstFloorRuleCells -
        storefrontCellsInMatrix -
        residential;
      const note = data["matrixNote"] as { nonexistentCells?: unknown } | undefined;
      if (
        note?.nonexistentCells !==
        phantom + nonexistentCells + firstFloorRuleCells
      ) {
        warnings.push(
          `銷售表 ${cells} 格扣除無此戶與1F住家欄位格後仍大於住家總戶 ${residential}，多出 ${phantom} 格應為無此戶（位置已知用「-」標格、位置未知在 matrixNote.nonexistentCells 寫 ${phantom + nonexistentCells + firstFloorRuleCells} 並註明位置待查證），未登錄不得把這 ${phantom} 格算入`,
        );
      }
    }
  }
  let inserted = 0;
  let updated = 0;
  let totalTransactions = 0;
  if (args.transactions) {
    const r = await upsertTransactions(ctx, projectId, args.transactions, args.replaceTransactions, typeof bs === "string" ? bs : undefined);
    inserted = r.inserted;
    updated = r.updated;
    totalTransactions = r.total;
    // 車位/房屋坪正規化修正一律回報，不靜默改。
    warnings.push(...r.warnings);
    if (args.expectedRegistered != null && totalTransactions < args.expectedRegistered) {
      warnings.push(
        `明細已匯入 ${totalTransactions}/${args.expectedRegistered} 筆，尚待完整匯入`,
      );
    }
  }
  /* 新社區第一次匯入完成（status 由非 imported 轉 imported，
     含 addCommunity 待查證後首次匯入、直接 importData 新建）：
     自動加入房價／獲利率兩邊勾選偏好（已存在時）。已匯入
     社區的更新匯入不走這裡，使用者手動取消的勾選不加回。 */
  if (
    existingData["status"] !== "imported" &&
    data["status"] === "imported"
  ) {
    await addSlugToCompareSelections(ctx, args.slug);
    // 生活機能是 client 靜態試算資料（life-circle-data.ts），
    // importData 不會自動長出來；首次匯入回報列待辦，查證端
    // 同趟試算寫入並重建，否則社區頁顯示待試算（步驟見
    // docs/IMPORT.md 生活機能與捷運步行節）。捷運步行已由
    // 上方 mrtWalk 自動計算、結果另列 warnings。
    warnings.push(
      "待辦：生活機能分析尚未試算（importData 不自動產生）。請同趟以門牌座標試算 13 項寫入 client/src/life-circle-data.ts 的 LIVING_AMENITY_BY_SLUG[slug]（機車標準寫 LIVING_AMENITY_MOTO_BY_SLUG、試算日期寫 LIVING_AMENITY_DATE）並重建；未試算前社區頁顯示待試算。步驟見 docs/IMPORT.md",
    );
  }
  /* 匯入完成失效首頁＋該社區＋比較查詢：新社區、生活圈／
     建商／年份等新選項在同一 session 局部更新出現，不需
     重新整理；社區頁 memo 且 props 不吃首頁資料，正在看別的
     社區頁不閃不跳。 */
  invalidateHomeAndProject(ctx, args.slug);
  return { ok: true, cancelled: false, cells, registeredCells, nonexistentCells, inserted, updated, totalTransactions, warnings };
}

/* 社區頁資料包（getProject 回傳）：
   project 基本資料＋cells 銷售表＋transactions 明細。 */
const projectBundleSchema = z.object({
  project: z.object({
    slug: z.string(),
    name: z.string(),
    city: z.string(),
    district: z.string(),
    builder: z.string(),
    data: projectDataSchema,
    status: z.string(),
    updateRequested: z.boolean(),
    updateRequestedAt: z.string().nullable(),
    updatedAt: z.string(),
  }),
  cells: z.array(
    z.object({
      building: z.string(),
      unit: z.string(),
      floor: z.number(),
      status: z.string(),
    }),
  ),
  transactions: z.array(txSchema.extend({ id: z.number(), note: z.string() })),
});

async function loadProjectBundle(
  ctx: Ctx,
  proj: typeof schema.projects.$inferSelect,
): Promise<z.infer<typeof projectBundleSchema>> {
  const db = ctx.db<typeof schema>();
  const cells = await db
    .select()
    .from(schema.matrixCells)
    .where(eq(schema.matrixCells.projectId, proj.id));
  const txs = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.projectId, proj.id));
  const projData = parseProjectData(proj.dataJson);
  return {
    project: {
      slug: proj.slug,
      name: proj.name,
      city: proj.city,
      district: proj.district,
      builder: proj.builder,
      data: projData,
      ...updateState(projData, txs.length),
      updatedAt: proj.updatedAt.toISOString(),
    },
    cells: cells.map((c) => ({
      building: c.building,
      unit: c.unit,
      floor: c.floor,
      status: c.status,
    })),
    transactions: txs.map((t) => ({
      id: t.id,
      building: t.building,
      unit: t.unit,
      floor: t.floor,
      totalFloors: t.totalFloors,
      rooms: t.rooms,
      halls: t.halls,
      baths: t.baths,
      areaPing: t.areaPing,
      housePing: t.housePing,
      parkingPing: t.parkingPing,
      parkingPriceWan: t.parkingPriceWan,
      parkingType: t.parkingType,
      parkingSource: t.parkingSource,
      parkingAlt: t.parkingAltJson
        ? (JSON.parse(t.parkingAltJson) as {
            source: string;
            parkingPing?: number | null;
            parkingPriceWan?: number | null;
            parkingType?: string | null;
          })
        : null,
      totalPriceWan: t.totalPriceWan,
      unitPriceWan: t.unitPriceWan,
      landPing: t.landPing,
      tradeDate: t.tradeDate,
      source: t.source,
      note: t.note,
      category: t.category,
    })),
  };
}

/* 檢查更新：只讀取 GitHub 上公開的 version.json，不傳送任何
   使用者資料。抓取或解析失敗回傳 ok:false，不丟例外。 */
const APP_CURRENT_VERSION = "1.0.12";
const APP_REPO_URL = "https://github.com/t5957810/real-estate-green-app";
const APP_VERSION_JSON_URL =
  "https://raw.githubusercontent.com/t5957810/real-estate-green-app/master/version.json";

function parseSemver(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
function compareSemver(a: string, b: string): number | null {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    const a = pa[i] ?? 0;
    const b = pb[i] ?? 0;
    if (a !== b) return a > b ? 1 : -1;
  }
  return 0;
}

export const Actions = {
  getHome: defineAction({
    description: "列出已匯入的建案與使用者偏好，供首頁搜尋與顯示建案卡片。",
    request: z.object({}),
    response: z.object({
      projects: z.array(
        z.object({
          slug: z.string(),
          name: z.string(),
          city: z.string(),
          district: z.string(),
          builder: z.string(),
          data: projectDataSchema,
          importedCount: z.number(),
          // 單價範圍（不含特殊交易）：依已匯入明細現算，
          // 無符合明細時 null。首頁卡片單價範圍用這組，不用彙總值。
          unitPriceRangeMinWan: z.number().nullable(),
          unitPriceRangeMaxWan: z.number().nullable(),
          // 均價推算（v1.0.5）：社區卡均價優先用匯入彙總
          // aggregate，缺值時用這組依明細現算的均價（排除
          // 特殊交易與疑重複，與單價範圍同口徑），舊資料
          // 沒填 aggregate 也顯示得出均價。
          unitPriceAvgWan: z.number().nullable(),
          status: z.string(),
          updateRequested: z.boolean(),
          updateRequestedAt: z.string().nullable(),
          updatedAt: z.string(),
        }),
      ),
      prefs: z.record(z.string(), z.unknown()),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.projects)
        .orderBy(asc(schema.projects.id));

      const txs = await db.select().from(schema.transactions);
      // 特殊交易判定與 client isSpecial 同口徑：category 非 general，
      // 或備註／來源明寫特殊關係／債權債務（更名登記不在此列）。
      const specialKeywords = [
        "親友、員工、共有人或其他特殊關係",
        "受債權債務關係影響",
        "債務抵償",
        "債權債務",
      ];
      const isSpecialTx = (t: (typeof txs)[number]) =>
        (!!t.category && t.category !== "general") ||
        specialKeywords.some((k) => `${t.note ?? ""} ${t.source ?? ""}`.includes(k));
      return {
        projects: rows.map((r) => {
          const data = JSON.parse(r.dataJson) as Record<string, unknown>;
          const projectTxs = txs.filter((t) => t.projectId === r.id);
          const importedCount = projectTxs.length;
          // 單價最高／最低一律排除特殊交易與疑重複（與社區頁
          // 單價範圍卡同口徑）。
          const rangePrices = projectTxs
            .filter(
              (t) =>
                t.unitPriceWan != null &&
                !t.source.includes("疑重複") &&
                !isSpecialTx(t),
            )
            .map((t) => t.unitPriceWan as number);
          return {
            slug: r.slug,
            name: r.name,
            city: r.city,
            district: r.district,
            builder: r.builder,
            data,
            importedCount,
            unitPriceRangeMinWan: rangePrices.length
              ? Math.min(...rangePrices)
              : null,
            unitPriceRangeMaxWan: rangePrices.length
              ? Math.max(...rangePrices)
              : null,
            unitPriceAvgWan: rangePrices.length
              ? rangePrices.reduce((a, b) => a + b, 0) / rangePrices.length
              : null,
            ...updateState(data, importedCount),
            updatedAt: r.updatedAt.toISOString(),
          };
        }),
        prefs: await loadPrefs(ctx),
      };
    },
  }),

  getProject: defineAction({
    description:
      "取得單一建案的基本資料、銷售表格與已匯入成交明細。查無該 slug 時 project 回 null、cells 與 transactions 回空陣列。",
    request: z.object({ slug: z.string().trim().min(1) }),
    response: z.object({
      project: projectBundleSchema.shape.project.nullable(),
      cells: projectBundleSchema.shape.cells,
      transactions: projectBundleSchema.shape.transactions,
      prefs: z.record(z.string(), z.unknown()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [proj] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.slug, args.slug));
      if (!proj)
        return {
          project: null,
          cells: [],
          transactions: [],
          prefs: await loadPrefs(ctx),
        };
      const bundle = await loadProjectBundle(ctx, proj);
      return { ...bundle, prefs: await loadPrefs(ctx) };
    },
  }),

  getProfitCompare: defineAction({
    description:
      "取得全部建案的成交明細（轉手獲利與單價計算所需欄位），供首頁獲利率比較 tab 以與社區頁相同的口徑計算各社區平均與中位數獲利率、轉手組數、各房型平均價差與獲利王，並供房價比較 tab 計算各社區成交單價走勢（每月中位單價）、期間中位單價排名、近期變化、各房型中位單價與單價最高／最低成交，並供捷運地圖 tab 計算各社區所選日期區間內單價／總價最低～最高範圍、中位與筆數（排除疑重複、解約、特殊交易含店面/一樓/透天/事務所與無單價紀錄）。",
    request: z.object({}),
    response: z.object({
      projects: z.array(
        z.object({
          slug: z.string(),
          transactions: z.array(
            z.object({
              id: z.number(),
              building: z.string(),
              unit: z.string(),
              floor: z.number(),
              rooms: z.number().nullable(),
              areaPing: z.number().nullable(),
              housePing: z.number().nullable(),
              parkingPing: z.number().nullable(),
              parkingPriceWan: z.number().nullable(),
              parkingType: z.string().nullable(),
              parkingSource: z.string().nullable(),
              totalPriceWan: z.number(),
              unitPriceWan: z.number().nullable(),
              tradeDate: z.string(),
              source: z.string(),
              note: z.string(),
              category: z.enum(["general", "townhouse", "storefront", "office", "special"]),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.projects)
        .orderBy(asc(schema.projects.id));
      const txs = await db.select().from(schema.transactions);
      return {
        projects: rows.map((r) => ({
          slug: r.slug,
          transactions: txs
            .filter((t) => t.projectId === r.id)
            .map((t) => ({
              id: t.id,
              building: t.building,
              unit: t.unit,
              floor: t.floor,
              rooms: t.rooms,
              areaPing: t.areaPing,
              housePing: t.housePing,
              parkingPing: t.parkingPing,
              parkingPriceWan: t.parkingPriceWan,
              parkingType: t.parkingType,
              parkingSource: t.parkingSource,
              totalPriceWan: t.totalPriceWan,
              unitPriceWan: t.unitPriceWan,
              tradeDate: t.tradeDate,
              source: t.source,
              note: t.note,
              category: t.category,
            })),
        })),
      };
    },
  }),

  setPreference: defineAction({
    description: "保存偏好型選擇器（排序、過濾、每頁筆數、檢視模式、目前棟別）到伺服器端。",
    request: z.object({ key: z.string().trim().min(1).max(64), value: z.unknown() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const valueJson = JSON.stringify(deepTrimStrings(args.value ?? null));
      const [existing] = await db
        .select()
        .from(schema.uiPreferences)
        .where(eq(schema.uiPreferences.key, args.key));
      if (existing) {
        await db
          .update(schema.uiPreferences)
          .set({ valueJson })
          .where(eq(schema.uiPreferences.key, args.key));
      } else {
        await db.insert(schema.uiPreferences).values({ key: args.key, valueJson });
      }
      return { ok: true };
    },
  }),

  checkForUpdate: defineAction({
    description:
      "檢查 GitHub 公開 version.json 是否有新版。只送出公開讀取請求，不傳任何使用者資料；失敗回傳 ok:false，不丟例外。",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      current: z.string(),
      latest: z.string().nullable(),
      hasUpdate: z.boolean(),
      repoUrl: z.string(),
      notes: z.string().nullable(),
      error: z.string().nullable(),
    }),
    async handler() {
      const fail = (error: string) => ({
        ok: false,
        current: APP_CURRENT_VERSION,
        latest: null,
        hasUpdate: false,
        repoUrl: APP_REPO_URL,
        notes: null,
        error,
      });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(APP_VERSION_JSON_URL, {
          signal: controller.signal,
          headers: { accept: "application/json" },
        });
        if (!res.ok) return fail(`http-${res.status}`);
        const data = (await res.json()) as {
          version?: unknown;
          repo?: unknown;
          notes?: unknown;
        };
        const latest =
          typeof data.version === "string" ? data.version.trim() : "";
        const cmp = compareSemver(latest, APP_CURRENT_VERSION);
        if (!latest || cmp == null) return fail("invalid-version");
        return {
          ok: true,
          current: APP_CURRENT_VERSION,
          latest,
          hasUpdate: cmp > 0,
          repoUrl:
            typeof data.repo === "string" && data.repo.trim()
              ? data.repo.trim()
              : APP_REPO_URL,
          notes:
            typeof data.notes === "string" && data.notes.trim()
              ? data.notes.trim()
              : null,
          error: null,
        };
      } catch {
        return fail("fetch-failed");
      } finally {
        clearTimeout(timer);
      }
    },
  }),

  addCommunity: defineAction({
    description:
      "新增社區（待查證匯入）：建立社區紀錄並保存備註、生活圈、查詢別名 aliases 與來源連結 sourceLinks（全部選填）。aliases 為通用鍵值：moi 是內政部查詢別名，其餘來源用自訂鍵（如 OOO、XX，英文字母開頭、英數與 -_、最長 20 字），other 為其他別名陣列或逗號/頓號分隔字串；解決各來源名稱不一致（同一社區在不同來源可能叫不同名字）。與社區名稱相同或重複的別名自動去重不報錯，別名與其他社區名稱相同只在 warnings 提示不擋下；查證時每個來源優先用該來源別名查詢、其次 other、最後社區名稱，實際查詢名記錄在 sourceSummaries note／discrepancies。sourceLinks 為通用來源連結陣列 [{label 來源名稱, url 連結}]，使用者提供的連結照存並列入資料來源與來源摘要；出廠預設來源只有內政部實價登錄一列。lifeCircle 生活圈為自由填寫（內政部得不到的資訊），查不到留空待查證、不猜，查證匯入時以 importData 帶入修正並寫 lifeCircleSource 註明來源。名稱重複時擋下；建立成功即自動標記 updateRequested 查證中並記錄要求時間（等同使用者按了社區右上角更新按鈕，不用再按一次），供 Muse 背景檢查撿起查證後以 importData 匯入（預設查內政部實價登錄；若使用者另行加入其他來源，角色分工參考：XX 銷售表較準、整欄未賣要用 OOO 或內政部補欄、OOO 成交明細較準、筆數多者為主、衝突並列不合併），取消協議同 requestUpdate（expectedUpdateRequestedAt 為建立時間）。建立成功當下即自動加入房價比較、獲利率比較與捷運地圖社區選擇勾選偏好（偏好已存在時，不等查證匯入完成），已選縣市／行政區／生活圈／建商／類型篩選的選項計數與比較結果立刻納入新社區；停止新增撤回刪除時同步移除勾選。已匯入社區的更新仍須使用者按更新按鈕（requestUpdate），別名補填/修改用 updateAliases。",
    request: z.object({
      name: z.string().trim().min(1).max(60),
      city: z.string().trim().max(20).optional(),
      district: z.string().trim().max(20).optional(),
      lifeCircle: z.string().trim().max(40).optional(),
      builder: z.string().trim().max(60).optional(),
      sourceLinks: z
        .array(
          z.object({
            label: z.string().trim().min(1).max(60),
            url: z.string().trim().max(500),
          }),
        )
        .max(10)
        .optional(),
      moiNote: z.string().trim().max(500).optional(),
      note: z.string().trim().max(1000).optional(),
      aliases: aliasInputSchema.optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      slug: z.string(),
      error: z.string().nullable(),
      updateRequested: z.boolean(),
      updateRequestedAt: z.string().nullable(),
      warnings: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // 所有文字欄位儲存/比對前 trim（名稱重複判斷以 trim 後為準）。
      const name = args.name.trim();
      const sourceLinks = (args.sourceLinks ?? [])
        .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
        .filter((link) => link.label && link.url);
      const moiNote = args.moiNote?.trim() ?? "";
      const note = args.note?.trim() ?? "";
      const existing = await db.select().from(schema.projects);
      if (existing.some((p) => p.name.trim() === name)) {
        return { ok: false, slug: "", error: `「${name}」已經在清單裡了，不用重複新增。`, updateRequested: false, updateRequestedAt: null, warnings: [] };
      }
      for (const link of sourceLinks) {
        if (!/^https?:\/\//i.test(link.url)) {
          return { ok: false, slug: "", error: `「${link.label}」連結格式不正確，請貼上完整網址。`, updateRequested: false, updateRequestedAt: null, warnings: [] };
        }
      }
      // 生活圈自由填寫、待查證：不寫死選項，查不到留空不猜。
      const lifeCircle = args.lifeCircle?.trim() ?? "";
      const slug = `community-${Date.now().toString(36)}`;
      const queriedAt = new Date().toISOString().slice(0, 10);
      // 新增成功即自動送出查證：與 requestUpdate 同一組旗標＋
      // 要求時間，背景檢查照常撿起；data.status 仍 pending
      // （updateState 會以 updateRequested 顯示 updating／
      // 查證中），停止新增的撤回刪除也仍可運作。
      const updateRequestedAt = new Date().toISOString();
      // 查詢別名正規化（去重、與社區名稱相同者移除）；來源摘要
      // 先記下預定查詢名，查證後由 importData 記錄實際查詢名。
      const aliases = normalizeAliases(args.aliases, name);
      const moiAlias =
        aliases && typeof aliases["moi"] === "string"
          ? (aliases["moi"] as string)
          : undefined;
      const data: Record<string, unknown> = {
        status: "pending",
        updateRequested: true,
        updateRequestedAt,
        address: "",
        propertyType: "",
        buildingStructure: "unknown",
        schoolDistrict: "",
        lifeCircle,
        lifeCircleSource: lifeCircle ? "新增社區時填寫，待查證確認" : "",
        queriedAt,
        sourceLinks,
        moiNote,
        note,
        ...(aliases ? { aliases } : {}),
        discrepancies: [],
        sources: [
          ...sourceLinks.map((link) => ({
            label: link.label,
            url: link.url,
            note: "待查證匯入",
          })),
          {
            label: "內政部實價登錄開放資料",
            url: "https://plvr.land.moi.gov.tw/",
            note: moiNote || "待查證匯入",
          },
        ],
        sourceSummaries: [
          ...sourceLinks.map((link) => ({
            source: link.label,
            url: link.url,
            queriedAt: "",
            status: "pending",
            note: "已提供連結，待查證",
          })),
          {
            source: "內政部實價登錄",
            url: "https://plvr.land.moi.gov.tw/",
            queriedAt: "",
            status: "pending",
            note: moiAlias
              ? `以別名「${moiAlias}」查詢，待查證`
              : moiNote || "待查證",
          },
        ],
      };
      await upsertProject(
        ctx,
        slug,
        name,
        args.city?.trim() ?? "",
        args.district?.trim() ?? "",
        args.builder?.trim() ?? "",
        data,
      );
      // 新增當下就自動加入比較與地圖勾選（不等查證匯入）：
      // 已選縣市／行政區／生活圈等篩選的計數與結果立刻納入
      // 新社區，各分頁一致。
      await addSlugToCompareSelections(ctx, slug);
      invalidateHomeAndProject(ctx, slug);
      return {
        ok: true,
        slug,
        error: null,
        updateRequested: true,
        updateRequestedAt,
        warnings: aliasConflictWarnings(aliases, existing),
      };
    },
  }),

  updateAliases: defineAction({
    description:
      "補填或修改已匯入（或待查證）社區的查詢別名 data.aliases（通用鍵值）：moi 內政部查詢別名、其餘來源用自訂鍵（如 OOO、XX）、other 其他別名（陣列或逗號/頓號分隔字串），全部選填、全部清空即移除別名。與社區名稱相同或重複的別名自動去重不報錯；別名與其他社區名稱相同只在 warnings 提示不擋下（同名建案可能存在）。存檔後首頁與獲利率比較搜尋（可搜全部別名）、社區頁別名顯示（通用顯示鍵名與別名）立即生效，下次更新查證時每個來源優先用該來源別名查詢、其次 other、最後社區名稱，實際查詢名記錄在 sourceSummaries note／discrepancies。",
    request: z.object({ slug: z.string().trim().min(1), aliases: aliasInputSchema }),
    response: z.object({
      ok: z.boolean(),
      slug: z.string(),
      aliases: aliasResponseSchema,
      warnings: z.array(z.string()),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [proj] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.slug, args.slug));
      if (!proj) {
        return {
          ok: false,
          slug: args.slug,
          aliases: null,
          warnings: [],
          error: "找不到這個社區，請重新整理清單後再試。",
        };
      }
      const data = JSON.parse(proj.dataJson) as Record<string, unknown>;
      const aliases = normalizeAliases(args.aliases, proj.name);
      if (aliases) data["aliases"] = aliases;
      else delete data["aliases"];
      await db
        .update(schema.projects)
        .set({ dataJson: JSON.stringify(data), updatedAt: new Date() })
        .where(eq(schema.projects.id, proj.id));
      const all = await db.select().from(schema.projects);
      invalidateHomeAndProject(ctx, proj.slug);
      return {
        ok: true,
        slug: proj.slug,
        aliases,
        warnings: aliasConflictWarnings(aliases, all, proj.slug),
        error: null,
      };
    },
  }),

  requestUpdate: defineAction({
    description:
      "使用者按下社區右上角更新按鈕後呼叫：把該社區標記為已要求更新（查證中）並記錄要求時間，供 Muse 背景檢查撿起查證後以 importData 匯入；重複要求不重置時間。查證預設以內政部實價登錄為來源；若使用者另行加入其他來源，角色分工參考：XX 銷售表較準、整欄未賣要用 OOO 或內政部補欄、OOO 成交明細較準、筆數多者為主、衝突並列不合併、車位拆分以 OOO／XX 有提及者為主並標來源。查證前先以 getProject 讀 data.aliases 查詢別名（通用鍵值，moi 為內政部、其餘為自訂來源鍵、other 為其他別名）：每個來源優先用該來源別名查詢、其次 other、最後社區名稱，實際查詢名記錄在 importData 的 sourceSummaries note／discrepancies。背景查證取消協議：撿起時記下 updateRequestedAt，每一步（查各來源、匯入）開始前先以 getProject 確認 updateRequested 仍為 true 且 updateRequestedAt 未變，使用者按停止（cancelUpdate）後旗標會被清除——一發現被取消就立刻停下、不要再存檔、不要跳成功通知；最後 importData 必須帶 expectedUpdateRequestedAt=記下的時間，被取消時伺服器會拒絕匯入保留原資料。",
    request: z.object({ slug: z.string().trim().min(1) }),
    response: z.object({
      ok: z.boolean(),
      slug: z.string(),
      status: z.string(),
      updateRequested: z.boolean(),
      updateRequestedAt: z.string().nullable(),
      alreadyRequested: z.boolean(),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [proj] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.slug, args.slug));
      if (!proj) {
        return {
          ok: false,
          slug: args.slug,
          status: "pending",
          updateRequested: false,
          updateRequestedAt: null,
          alreadyRequested: false,
          error: "找不到這個社區，請重新整理清單後再試。",
        };
      }
      const data = JSON.parse(proj.dataJson) as Record<string, unknown>;
      if (data["updateRequested"] === true) {
        const at =
          typeof data["updateRequestedAt"] === "string" ? data["updateRequestedAt"] : null;
        return {
          ok: true,
          slug: proj.slug,
          status: "updating",
          updateRequested: true,
          updateRequestedAt: at,
          alreadyRequested: true,
          error: null,
        };
      }
      const now = new Date().toISOString();
      data["updateRequested"] = true;
      data["updateRequestedAt"] = now;
      delete data["updateCancelledAt"];
      delete data["updateCancelledFor"];
      await db
        .update(schema.projects)
        .set({ dataJson: JSON.stringify(data), updatedAt: new Date() })
        .where(eq(schema.projects.id, proj.id));
      invalidateHomeAndProject(ctx, proj.slug);
      return {
        ok: true,
        slug: proj.slug,
        status: "updating",
        updateRequested: true,
        updateRequestedAt: now,
        alreadyRequested: false,
        error: null,
      };
    },
  }),

  cancelUpdate: defineAction({
    description:
      "使用者在更新查證進行中按下停止按鈕後呼叫：清除該社區的已要求更新（查證中）旗標並記錄取消時間與被取消的要求時間，保留原資料不被半成品覆蓋。背景查證每一步開始前檢查 getProject 的 updateRequested 旗標，一發現被清除就停下、不存檔、不跳成功通知；importData 帶 expectedUpdateRequestedAt 時也會被伺服器拒絕。",
    request: z.object({ slug: z.string().trim().min(1) }),
    response: z.object({
      ok: z.boolean(),
      slug: z.string(),
      wasRequested: z.boolean(),
      updateCancelledAt: z.string().nullable(),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [proj] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.slug, args.slug));
      if (!proj) {
        return {
          ok: false,
          slug: args.slug,
          wasRequested: false,
          updateCancelledAt: null,
          error: "找不到這個社區，請重新整理清單後再試。",
        };
      }
      const data = JSON.parse(proj.dataJson) as Record<string, unknown>;
      const wasRequested = data["updateRequested"] === true;
      const now = new Date().toISOString();
      if (wasRequested) {
        data["updateCancelledFor"] =
          typeof data["updateRequestedAt"] === "string"
            ? data["updateRequestedAt"]
            : now;
        data["updateCancelledAt"] = now;
      }
      data["updateRequested"] = false;
      data["updateRequestedAt"] = null;
      await db
        .update(schema.projects)
        .set({ dataJson: JSON.stringify(data), updatedAt: new Date() })
        .where(eq(schema.projects.id, proj.id));
      invalidateHomeAndProject(ctx, proj.slug);
      return {
        ok: true,
        slug: proj.slug,
        wasRequested,
        updateCancelledAt: wasRequested ? now : null,
        error: null,
      };
    },
  }),

  deleteJustAddedCommunity: defineAction({
    description:
      "僅供使用者停止「剛新增社區」動作時撤回：只刪除尚無任何成交明細與銷售表格、狀態仍為待查證匯入的社區；已有資料的社區一律拒絕刪除，保留原資料。",
    request: z.object({ slug: z.string().trim().min(1) }),
    response: z.object({
      ok: z.boolean(),
      slug: z.string(),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [proj] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.slug, args.slug));
      if (!proj) return { ok: true, slug: args.slug, error: null };
      const data = JSON.parse(proj.dataJson) as Record<string, unknown>;
      const txs = await db
        .select({ id: schema.transactions.id })
        .from(schema.transactions)
        .where(eq(schema.transactions.projectId, proj.id));
      const cells = await db
        .select({ id: schema.matrixCells.id })
        .from(schema.matrixCells)
        .where(eq(schema.matrixCells.projectId, proj.id));
      if (data["status"] !== "pending" || txs.length > 0 || cells.length > 0) {
        return {
          ok: false,
          slug: args.slug,
          error: "這個社區已有資料，不能以停止新增的方式刪除。",
        };
      }
      await db.delete(schema.projects).where(eq(schema.projects.id, proj.id));
      await removeSlugFromCompareSelections(ctx, args.slug);
      invalidateHomeAndProject(ctx, args.slug);
      return { ok: true, slug: args.slug, error: null };
    },
  }),

  importData: defineAction({
    description:
      "匯入或更新建案資料（通用多來源架構，出廠預設只用內政部實價登錄；其他來源由使用者自行加入後照同一介面匯入，來源名稱一律自由文字、程式不寫死特定來源）。來源角色分工與對帳口徑（加入其他來源時參考，代稱 OOO／XX 為兩個常見來源的代稱）：XX 銷售表較準、XX 銷售表整欄未賣的欄位不顯示時要用 OOO 或內政部補欄（不得因 XX 未顯示就判定該欄不存在，補欄來源在 discrepancies/sourceSummaries 註明，整欄未賣欄房型已知時寫 data.columnLayouts 以該房型已賣平均估、無此戶格所在欄位寫 matrixNote.phantomColumns 自該欄房型扣減，房型不明才列房型未定依已知欄位房型分布推估）；OOO 成交明細較準（OOO 銷售表格子有時有問題、與明細衝突以 OOO 成交明細為準）；各來源筆數不同時筆數多者為主（同口徑比較、重複列查證不補）；來源數值衝突並列不合併，在 discrepancies/sourceSummaries 註明差異與採用的口徑；車位拆分以 OOO／XX 有提及者為主並標來源（見逐筆車位規則）。只用內政部時的口徑：銷售表只列已登錄格（內政部逐筆有的戶別才建格，未登錄骨架不推論、不硬估總戶，總戶未知就留空顯示待查證）；基本資訊內政部得不到的一律留空顯示待查證、不猜。完整骨架（未登錄格、無此戶格、總戶拆分）有查證來源時照下方規格匯入，剩餘可賣推估等邏輯照常運作。基本資料（data 含 addressNote 地址說明（路段/門牌未定等，畫面收進地址列 ⓘ，address 只放地址本身）、publicRatio 公設比（如 33.80%，獨立欄位不要寫進 structure 構造）、propertyType 類型（預售屋/成屋/中古屋，決定完工列標籤）與 completion（預售屋填預計完工時間如 2029年Q4、畫面標「預計完工」；成屋/中古屋填屋齡如 約2年、畫面標「屋齡」，值不要重複寫屋齡字樣；未知類型畫面標「完工/屋齡」不猜）、schoolDistrict 學區 {elementary 國小, juniorHigh 國中, source 來源註記}，查不到留空顯示待查證；lifeCircle 生活圈為自由填寫，來源寫 data.lifeCircleSource，查不到留空待查證不猜；匯入未帶 lifeCircle 或帶空字串時保留既有值不清除；aliases 查詢別名為通用鍵值 {moi 內政部別名, OOO/XX 等自訂來源鍵別名, other 其他別名陣列}：查證時每個來源優先用該來源別名查詢、其次 other、最後社區名稱，實際查詢名必須記錄在 sourceSummaries note／discrepancies；匯入未帶 aliases 或帶空值時保留既有別名不清除，帶有效 aliases 時正規化（去重、與社區名稱相同者移除）後更新，查證發現新別名可在此補上；sourceSummaries 為通用來源摘要陣列，每列必填 {source 來源名稱, status 狀態（查證完成必填 \"verified\"、未查證 \"pending\"；UI 只在 verified 時顯示筆數與均價，缺 status 或 pending 時 note 寫了筆數也只顯示待查證）, count 筆數（verified 必填數字）, avgUnitPriceWan 均價萬/坪（verified 且 count>0 必填，欄位名就是 avgUnitPriceWan，不要寫 avg／unitPriceAvgWan）, minUnitPriceWan／maxUnitPriceWan 單價範圍（選填，填須兩欄都填）, queriedAt 查詢日期 YYYY-MM-DD（verified 必填）, url 連結（選填）, note 說明（查詢名、期間、差額原因；筆數與均價不要只寫在 note）}，畫面通用呈現每一列，出廠預設只帶內政部一列，加入其他來源就多加一列、差異分開列不合併，缺欄伺服器在 warnings 逐列明列（不擋匯入）；生活機能分析不是 importData 欄位，首次匯入 warnings 會列待辦，須同趟試算寫入 client/src/life-circle-data.ts 並重建（見 docs/IMPORT.md），捷運步行則由 data.address 自動計算；sources 為通用來源連結陣列 [{label, url, note}]）。buildingStructure 建築結構 multi/single/unknown 與 buildingCount 棟數，查證時依建案資料棟數與銷售表結構判定——每棟重複戶型編號如 A棟A1/B棟B1 為 multi、單一矩陣字母欄如 A–I 戶別為 single，不確定標 unknown 待確認、不亂標棟別；single 時明細與矩陣 building 與 unit 都填戶別字母、matrixUnits 每欄 [字母]，multi 時 building 填棟別、unit 填戶型編號；多棟但各欄棟別歸屬未取得時 buildingStructure 仍填 multi 並填 buildingCount，building 與 unit 都填門牌欄名，畫面整張銷售表以門牌欄呈現、左右捲動看全部欄，不逐欄切棟，嚴禁把每一門牌欄當一棟；棟別歸屬查證到後改 building=棟別、unit=戶型編號即恢復棟別切換。銷售表（matrix 以棟別為鍵、樓層字串為鍵、●已登錄/○未登錄/-無此戶字串為值；matrixUnits 每棟欄位清單必填，欄數須與字串長度一致；格子狀態另有 sold_unregistered/unknown 由資料帶入時保留）；對帳：data.totalUnits 總戶數須拆 data.unitBreakdown {residential 住家, storefront 店面, office 一般事務所（有才寫）}，銷售表通常只含住家樓層、店面在表外，未登錄＝住家總戶－已登錄住家，矩陣格數大於住家總戶時多出的格是無此戶不得算未登錄——位置已知用「-」標格、位置未知在 data.matrixNote 寫 {cells, registered, unregistered 對帳後未登錄戶數, totalUnits, invisibleUnits 表內未可見住家戶數, nonexistentCells 無此戶格數, outsideUnits 表外戶數} 並在 discrepancies 註明位置待查證、不猜位置；不可見戶原則待查證不硬估，僅查證已確認不可見戶數且明確要求依已知欄位房型分布推估時才加 matrixNote.invisibleEstimate=\"distribution\" 與 invisibleEstimateNote 標明推估來源，畫面另列銷售表不可見推估細項；一樓店面若以S1/S2等店面欄併入銷售表，single時 building 與 unit 都填S1/S2、floor=1、category=storefront，畫面剔除特殊交易開啟時隱藏店面欄、取消剔除後加回；multi時店面欄位不是棟別——店面所在棟別已知就併入該棟欄位、未知就 building 填「店面」、unit 填S01/S1等店面代碼（matrix 以「店面」為鍵、matrixUnits 店面欄清單），嚴禁 building=unit=Sxx 把每間店面變成棟別切換（伺服器收到偽棟別編碼會自動合併改「店面」並在 warnings 回報）；一樓有店面時一樓戶數只算店面間數，1F住家欄位格（住家欄位延伸到1F的格）視為無此戶、不算戶數不算未登錄不進剩餘/總銷房型推估，銷售表1F列只顯示店面格、其餘欄無此戶，畫面依 unitBreakdown.storefront 自動扣除，匯入時勿把1F住家欄位格算進未登錄，店面格須以專屬店面欄或 category=storefront 標示；一樓住家與店面並存例外：依戶數對帳判定，住家格數（含1F住家格）不超過住家總戶時1F住家格是真實戶數、照同欄房型估不扣除，店面以專屬欄另列，取消剔除特殊交易後顯示；匯入前三式對齊：已登錄＋未登錄＋無此戶＝總格數、住家＋店面＋一般事務所＝總戶數、已賣唯一戶＋剩餘可賣＝總戶數，對不起來先查不要硬匯入。逐筆成交明細（依棟別/戶別/樓層/日期/總價去重更新；source 為自由文字來源名稱，如「內政部實價登錄」，預售期與成屋期須區分標示；坪數與車位：areaPing 總坪數、housePing 房屋坪、parkingPing 車位坪、parkingPriceWan 車位價、parkingType 車位型態；車位拆分以 OOO／XX 有提及者為主並標來源：查證時逐筆核對各來源車位欄位，主值填 parkingPing/parkingPriceWan/parkingType 並以 parkingSource 標主來源名稱（自由文字），單價扣車位口徑依此主值；另一來源值不同時填 parkingAlt {source, parkingPing, parkingPriceWan, parkingType} 並列保存、畫面並列呈現（明細外層不顯示來源、dialog 才顯示），不合併不選邊；房屋坪可由總坪減車位坪推得、車位坪可由總坪減房屋坪推得，伺服器會互推補齊並警告；各來源都沒有車位值才留空顯示未公開、不要自行編造，並在 discrepancies 標車位價待查證筆數）。預售總銷口徑：data.presaleSales {status: imported=預售逐筆已匯入/not_imported=預售逐筆未匯入（如成屋案只知預售筆數）/none=查證確認無預售期資料（畫面改以每戶最早一筆成屋首登總價加總估計並標明非預售總銷、含店面特殊、計入戶數對總戶數）/unknown=待查證, knownCount 已知預售筆數, totalWan/units 已查證真預售總銷彙總（有值絕不改用首登估計）, note}，成屋案若匯入預售逐筆、該筆 source 須標「預售期」與成屋期明細區分，解約戶在該筆 note 標「解約」（「解約後再次出售之交易」為重售有效筆照常匯入），銷售表下方預售總銷金額會加總每一戶預售總價、含特殊交易（透天/店面一樓/特殊關係）金額且不受刪除特殊交易開關影響、排除解約戶、同戶只計最近一筆未解約預售交易不重複計成屋期。剩餘可賣估算：data.totalUnits 總戶數與 data.layoutTotals 總格局分布戶數（如 {\"2房\":80,\"3房\":240,\"店面\":2}，合計須等於 totalUnits，查證取得各房型總戶數時填入；未知就留空、畫面標待查證不硬估）；畫面優先以銷售表同欄（同棟同戶型／同戶別欄，各樓層房型相同）已登錄戶房型推定未登錄格房型（一致或多數才推）、同欄同房型已賣平均總價估價，整欄無已登錄或欄內無多數房型者列房型未定並依已知欄位房型分布推估，無此戶格位置未知先自房型未定戶數扣減並註明誤差；layoutTotals 用於判定銷售表不可見戶房型或無銷售表時減已賣估算，不可見差額無 layoutTotals 且未明寫 matrixNote.invisibleEstimate=\"distribution\" 時標待查證不硬估、預估全部賣完顯示待查證；一樓店面分開估：有店面時 data.unitBreakdown.storefront（或 layoutTotals「店面」）必填店面總間數、店面逐筆 category 填 storefront，畫面先估完二樓以上住家房型再另列剩餘店面間數（總間數－已賣店面），每間以已賣店面平均總價預估、不考慮大小坪數，店面不混入一般房型平均、已賣店面不拉高住家平均，無已賣店面可參考時店面預估標待查證；一般事務所／辦公室逐筆 category 填 office（主要用途一般事務所一律 office，不得借用 storefront；畫面標「事務所」、斜紋保留格位、剔除開關含事務所、不計入住家統計/均價/轉手，總戶數寫 unitBreakdown.office），伺服器防呆：category=storefront 但樓層>1且非店面欄（S欄/店面欄），或備註/來源含一般事務所/辦公室者，自動改 office 並在 warnings 回報，真正店面（1樓或店面欄，含一至二樓店舖）維持 storefront；社區沒有店面時 unitBreakdown.storefront 填 0，一樓住家照同欄房型規則估、不另列店面；基本資料總戶數列住家/店面分開寫（如75戶，2戶店面，總計77戶），有一般事務所另寫 unitBreakdown.office，拆分來源寫入 data.totalUnitsNote 註明，各來源總戶數不一致時 totalUnitsNote 並列各來源總戶數、不選定單一說法，畫面總計顯示區間；店面戶數查不到時 unitBreakdown 不填店面，畫面標店面戶數待查證、不猜。同戶轉手可比性：漲跌與獲利只看同戶總價，房屋坪／總坪／車位坪記錄不同、缺值或拆分口徑不同都不得擋下不計；有車位但車位坪未公開時 housePing 留空，嚴禁把總坪填成房屋坪，匯入前檢查 housePing==areaPing 且有車位者一律視為錯誤（伺服器也會自動修正：車位坪已知以總坪減車位坪推、未公開清為空，修正筆數與戶別在 warnings 回報、不靜默改）；無車位編碼統一為空值：無車位時 parkingType/parkingPing/parkingPriceWan 全填 null、housePing 填總坪（房屋坪=總坪表示無車位），不要填 parkingType=「無」或車位坪/價 0；車位未公開則 housePing 與車位三欄都留空（畫面分「無車位」與「車位未公開」）；有車位但類型未公開 parkingType 留空、坪/價照填。伺服器收到舊編碼（無/0）會自動改空值並在 warnings 回報。特殊交易（親友/員工/共有人特殊關係、債權債務/債務抵償）category 填 special，伺服器依備註關鍵字也會自動修正並警告；更名登記為原購屋更名、不標特殊。新社區第一次匯入完成（status 轉 imported）會自動加入房價比較、獲利率比較與捷運地圖社區選擇勾選偏好（偏好已存在時；不存在維持首次進入帶入），使用者手動取消後更新匯入不重新加回。捷運步行自動補資料：data.address 填正確門牌即可，匯入時伺服器自動以 ArcGIS 門牌定位＋Valhalla 行人路網算到各捷運站出口的步行分鐘存 data.mrtWalk 並上捷運地圖（步速80公尺/分、直線2.6公里內才算、步行30分鐘內上圖；不在車站行政區但步行可達的社區照樣顯示），結果或待補原因回 warnings；定位信心不足不猜座標、warnings 明示待補，查證正確門牌後更新匯入即自動補上，不必人工改地圖資料檔。資料查核（通用查核清單）：逐案查核後寫 data.verification {status:\"complete\"|\"partial\", checkedAt:\"YYYY-MM-DD\", items:{transactions 成交筆數對帳, buildingStructure 棟別門牌欄結構, salesMatrix 銷售表對帳, basicInfo 基本資訊, schoolDistrict 學區里鄰, ageBasis 屋齡依據, specialTransactions 特殊交易標記} 七項布林, sources 通用鍵值 {moi:\"verified\"|\"limited\"|\"pending\", OOO:\"verified\", XX:\"limited\"}（moi 為內政部、其餘為自訂來源鍵；limited=該來源未完整讀取，如只讀到彙總，資料以其他來源補齊並交叉查證；畫面通用顯示來源鍵與狀態，查核摘要 note 用白話寫）, note:\"查核摘要與待查證項\"}；status=complete 僅當 items 七項全 true（未全 true 伺服器強制改 partial 並警告），畫面社區卡與社區頁顯示「資料查核完成」標籤，未全完成「查核待補」、無 verification「尚未查核」，下次社區有問題只查待補項目、不重查已完成。匯入未帶 verification 保留既有查核不清除；未同時帶新 verification 但帶新 transactions/matrix 或基本資訊欄位變動時，伺服器自動降 partial、受影響項目改回未完成並在 note 註明需複查（只改差異說明等文字小修不降級）。回報驗證後的筆數與 warnings。",
    request: z.object({
      slug: z.string().trim().min(1),
      name: z.string().trim().min(1),
      city: z.string().trim().min(1),
      district: z.string().trim().min(1),
      builder: z.string().trim().min(1),
      data: projectDataSchema,
      matrix: z.record(z.string(), z.record(z.string(), z.string())).optional(),
      matrixUnits: z.record(z.string(), z.array(z.string().min(1))).optional(),
      transactions: z.array(txSchema).max(2000).optional(),
      replaceTransactions: z.boolean().default(false),
      expectedRegistered: z.number().int().positive().optional(),
      expectedUpdateRequestedAt: z.string().min(1).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      cancelled: z.boolean(),
      cells: z.number(),
      registeredCells: z.number(),
      nonexistentCells: z.number(),
      inserted: z.number(),
      updated: z.number(),
      totalTransactions: z.number(),
      warnings: z.array(z.string()),
    }),
    async handler(ctx, args) {
      return runImportData(ctx, args);
    },
  }),

} satisfies ActionsModule;
