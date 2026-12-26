/* 生活機能分析 template 資料設定（乾淨版：型別與分類設定
   保留、社區試算資料為空，畫面顯示待試算）。
   LivingAmenityAnalysis（App.tsx）是可重用 template 元件，
   本檔只放資料設定：一份設定＝一個地區／車站群組的試算，
   含標題／副標、觸發車站群組 stationIds、地區標籤、試算
   日期與來源、限制說明、分類設定（分類名／重點色／順序）
   與社區資料（各分類最近分鐘／最近地點／15 分鐘內收錄數；
   車站分類 nearest 為最近站名、count15 為 null）。
   平均最近分鐘、最慢項目、15 分與 5 分達標數、摘要統計
   一律由元件依分類設定與資料推導，本檔不寫死項數與數字。
   之後有試算結果，只在本檔加設定或逐社區資料即可套用，
   不改元件邏輯；沒有試算資料的社區顯示「待試算」，
   不顯示假資料。試算口徑（供之後填資料時照做）：醫療三項
   （藥局／診所醫院／牙科）用健保署健保特約醫事機構名冊，
   其餘項目用 OpenStreetMap 地點，沿街道步行距離除以
   80 公尺/分；機車標準沿實際機車道路路網算行駛分鐘。
   靜態試算，不自動更新。 */

export interface LivingAmenityCategory {
  /** 分類鍵，對應社區 items 的 key。 */
  key: string;
  /** 顯示名稱。 */
  label: string;
  /** 重點色（色點／標籤輔助，文字標籤同時顯示）。 */
  color: string;
}

export interface LivingAmenityItem {
  /** 最近一處步行分鐘（沿街道、80 公尺/分）。 */
  minutes: number;
  /** 最近一處地點名稱（車站為最近站名）。 */
  nearest: string;
  /** 15 分鐘步行內收錄處數；不適用（如車站）為 null。 */
  count15: number | null;
}

export interface LivingAmenityCommunity {
  name: string;
  /** 社區 slug（查 LIVING_AMENITY_MOTO_BY_SLUG 機車標準資料）。 */
  slug?: string;
  items: Record<string, LivingAmenityItem>;
}

export interface LivingAmenityConfig {
  id: string;
  /** 區塊正式名稱（如「生活機能分析」）。 */
  title: string;
  /** 副標（試算範圍與日期，步行 15 分鐘標準）。 */
  subtitle: string;
  /** 機車 10 分鐘標準副標（未給時沿用 subtitle）。 */
  subtitleMoto?: string;
  /** 觸發車站群組 id（WALK_STATIONS 的 id）；選取任一站顯示。 */
  stationIds: string[];
  /** 地區標籤。 */
  areaLabel: string;
  /** 試算日期（靜態結果，非自動更新）。 */
  date: string;
  /** 理論由來條列（ⓘ 第一段，可選）。 */
  theory?: string[];
  /** 理論由來短版（副標下方直接顯示，可選）。 */
  theoryShort?: string;
  /** 理論核心段（短版下方另一段直接顯示，可選）。 */
  theoryCore?: string;
  /** 來源與口徑說明（ⓘ 第二段）。 */
  source: string;
  /** 限制說明條列（ⓘ 顯示）。 */
  limitations: string[];
  /** 分類設定：順序即 dialog 明細順序。 */
  categories: LivingAmenityCategory[];
  communities: LivingAmenityCommunity[];
}

/* ---------- 生活機能分析共用設定（地圖清單版＋社區頁單一版共用一份） ----------
   分類重點色／順序、理論由來、試算口徑與限制說明只定義
   一處：捷運地圖清單版（LIVING_AMENITY_CONFIGS）與社區
   詳細頁單一社區版（LIVING_AMENITY_BY_SLUG）共用，兩處
   ⓘ 說明與分鐘分級一致。13 項：醫療拆藥局／診所醫院／
   牙科、教育拆幼兒園／學校，另含大型商業與公車站；
   大型商業只留百貨公司／購物中心／夜市，量販店歸超市
   市場。分類重點色彼此拉開：大型商業紫、幼兒園粉紅、
   藥局深青、牙科鮮紅、公車站石板灰，色點一律配文字標籤。 */
/** 試算日期（尚無試算資料時為空字串，畫面顯示待試算）。 */
export const LIVING_AMENITY_DATE = "";

export const LIVING_AMENITY_CATEGORIES: LivingAmenityCategory[] = [
  { key: "超市市場", label: "超市市場", color: "#d96a00" },
  { key: "便利商店", label: "便利商店", color: "#0a6cff" },
  { key: "餐飲", label: "餐飲", color: "#ca8a04" },
  { key: "大型商業", label: "大型商業", color: "#9333ea" },
  { key: "幼兒園", label: "幼兒園", color: "#ec4899" },
  { key: "學校", label: "學校", color: "#1e40af" },
  { key: "藥局", label: "藥局", color: "#0f766e" },
  { key: "診所醫院", label: "診所醫院", color: "#0284c7" },
  { key: "牙科", label: "牙科", color: "#c2262f" },
  { key: "公園運動", label: "公園運動", color: "#7cb342" },
  { key: "文化社區", label: "文化社區", color: "#92400e" },
  { key: "公車站", label: "公車站", color: "#64748b" },
  { key: "車站", label: "車站", color: "#111827" },
];

/** 理論核心段：理論由來短版下方另一段直接顯示（兩段分開、
    段間留間隔），清單版與單一版共用、區塊截圖含此段；
    與 ⓘ 理論由來第二條同一來源（下方陣列引用本常數）。 */
export const LIVING_AMENITY_THEORY_CORE =
  "核心：從住家步行或騎腳踏車 15 分鐘內，能到工作、採買、醫療、教育、休閒等日常功能，減少長途通勤。";

export const LIVING_AMENITY_THEORY: string[] = [
  "「15 分鐘城市」由法國巴黎索邦大學教授 Carlos Moreno 於 2016 年提出，2020 年巴黎市長 Anne Hidalgo 納入市政推動後受國際關注。",
  LIVING_AMENITY_THEORY_CORE,
  "不是把人限制在社區內：日常必需就近完成，跨區移動仍靠捷運、公車等大眾運輸。",
];

/** 理論由來短版：與上方 ⓘ 說明同一來源、同一處定義，
    清單版與單一版副標下方共用這一行，不另寫矛盾版本；
    完整說明在 ⓘ。 */
export const LIVING_AMENITY_THEORY_SHORT =
  "理論由來：巴黎索邦大學教授 Carlos Moreno 2016 年提出，2020 年巴黎市長 Anne Hidalgo 納入市政推動；日常功能在步行 15 分鐘內就近完成，減少長途通勤。";

export const LIVING_AMENITY_SOURCE =
  "13 項指標（超市市場／便利商店／餐飲／大型商業／幼兒園／學校／藥局／診所醫院／牙科／公園運動／文化社區／公車站／車站），工作地點未納入，不限定社區要有捷運。超市市場含超市、傳統市場與量販店；大型商業為百貨公司、購物中心與夜市，量販店不計（雜貨店與小型零售不計）；公車站只量站牌距離與 15 分鐘內站牌數，不代表路線與班次；學校為最近學校（國小到大學不分），不等於學區學校，學區以基本資訊為準；文化社區為圖書館、藝文中心、劇場、博物館與社區活動中心。藥局／診所醫院／牙科用健保署健保特約醫事機構名冊（篩掉終止合約或歇業，地址定位後算沿街道距離；牙科依診療科別含牙科或名稱含牙醫／牙科判定，牙科診所不計入診所醫院，醫院與綜合診所同時計入診所醫院與牙科），其餘地點資料 OpenStreetMap，分鐘為沿街道步行距離除以 80 公尺/分（未計紅綠燈與站內步行）；車站為最近捷運／台鐵／高鐵站。平均為各項最近分鐘平均。另可切換台灣機車 10 分鐘標準：13 項改沿實際機車道路路網的行駛分鐘（遵守單行道、轉向限制與速限，禁行機車路段依地圖標註避開，迴避高速公路與快速道路），不用直線距離、不用步行距離換算；最近地點與 10 分鐘內收錄數同地點資料（醫療三項同健保名冊）。機車口徑達標為 10 分鐘內，配色 5 分內淺綠、10 分內黃、超過 10 分紅色標未達標。";

export const LIVING_AMENITY_LIMITATIONS: string[] = [
  "醫療三項只含健保特約機構，非特約自費診所／藥局不含，分鐘為健保特約口徑；幼兒園 OpenStreetMap 收錄不完整、分鐘為上限，實際通常更近。",
  "公車站只量站牌距離與密度，不代表路線多寡與班次；最近學校不等於學區學校，未算學區名額、工作地點、價格品質與人行道好不好走；達標指設施距離，不是生活品質全貌。",
  "機車 10 分鐘為離峰行駛時間估計：未含兩段式左轉待轉、紅綠燈實際等待、停車找位與步行進店、尖峰壅塞，市區實際通常更慢；禁行機車只避得開地圖有標註的路段，機車專用道與慢車道等車道級限制多未標註。",
  "靜態試算結果，非自動更新；尚無試算資料時顯示待試算，不顯示假資料。",
];

/** 捷運地圖清單版試算設定（乾淨版為空，之後有試算再加）。 */
export const LIVING_AMENITY_CONFIGS: LivingAmenityConfig[] = [];

/** 社區詳細頁「生活機能分析」單一社區模式資料：逐 slug
    對應，13 項同清單版，第 13 項為「車站」（最近捷運／
    台鐵／高鐵站）。representativeNote 為座標代表點待查證
    時的短註。乾淨版為空，沒有資料的社區顯示「待試算」。 */
export interface LivingAmenityCommunityData {
  name: string;
  city: string;
  district: string;
  /** 座標為代表點待查證時的短註；精確門牌定位無此欄。 */
  representativeNote?: string;
  items: Record<string, LivingAmenityItem>;
}

export const LIVING_AMENITY_BY_SLUG: Record<
  string,
  LivingAmenityCommunityData
> = {};

/** 機車 10 分鐘標準逐社區資料：沿實際機車道路路網算
    行駛分鐘（遵守單行道、轉向限制與速限，迴避高速公路
    與快速道路），未含兩段式左轉待轉、紅綠燈實際等待、
    停車找位與尖峰壅塞，分鐘為離峰行駛估計。清單版社區
    以 slug 查本表。乾淨版為空。 */
export interface LivingAmenityMotoItem {
  /** 最近一處機車行駛分鐘（沿實際機車道路路網）。 */
  minutes: number;
  /** 最近一處地點名稱（機車口徑最近可能與步行不同）。 */
  nearest: string;
  /** 機車 10 分鐘內收錄處數。 */
  count10: number;
}

export const LIVING_AMENITY_MOTO_BY_SLUG: Record<
  string,
  Record<string, LivingAmenityMotoItem>
> = {};
