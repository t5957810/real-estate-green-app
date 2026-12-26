DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  district TEXT NOT NULL,
  builder TEXT NOT NULL,
  data_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE matrix_cells (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  building TEXT NOT NULL,
  unit TEXT NOT NULL,
  floor INTEGER NOT NULL,
  status TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  building TEXT NOT NULL,
  unit TEXT NOT NULL,
  floor INTEGER NOT NULL,
  total_floors INTEGER,
  rooms INTEGER,
  halls INTEGER,
  baths INTEGER,
  area_ping REAL,
  house_ping REAL,
  parking_ping REAL,
  parking_price_wan REAL,
  parking_type TEXT,
  total_price_wan REAL NOT NULL,
  unit_price_wan REAL,
  land_ping REAL,
  trade_date TEXT NOT NULL,
  source TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE ui_preferences (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
