import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  district: text("district").notNull(),
  builder: text("builder").notNull(),
  dataJson: text("data_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const matrixCells = sqliteTable("matrix_cells", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  building: text("building").notNull(),
  unit: text("unit").notNull(),
  floor: integer("floor").notNull(),
  status: text("status", { enum: ["registered", "unregistered", "sold_unregistered", "unknown", "nonexistent"] }).notNull(),
});

export const transactions = sqliteTable("transactions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  building: text("building").notNull(),
  unit: text("unit").notNull(),
  floor: integer("floor").notNull(),
  totalFloors: integer("total_floors"),
  rooms: integer("rooms"),
  halls: integer("halls"),
  baths: integer("baths"),
  areaPing: real("area_ping"),
  housePing: real("house_ping"),
  parkingPing: real("parking_ping"),
  parkingPriceWan: real("parking_price_wan"),
  parkingType: text("parking_type"),
  // 車位資料來源（通用多來源：任一來源有提車位/車位價
  // 時以該來源為主）：parkingSource 標主來源名稱（自由
  // 文字，如內政部或自訂來源代稱），parkingAltJson 存另一
  // 來源不同值並列呈現，不合併不選邊。
  parkingSource: text("parking_source"),
  parkingAltJson: text("parking_alt_json"),
  totalPriceWan: real("total_price_wan").notNull(),
  unitPriceWan: real("unit_price_wan"),
  landPing: real("land_ping"),
  tradeDate: text("trade_date").notNull(),
  source: text("source").notNull(),
  note: text("note").notNull().default(""),
  category: text("category", { enum: ["general", "townhouse", "storefront", "office", "special"] }).notNull().default("general"),
});

export const uiPreferences = sqliteTable("ui_preferences", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
});
