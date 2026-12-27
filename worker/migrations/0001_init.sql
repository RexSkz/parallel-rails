CREATE TABLE IF NOT EXISTS beatmaps (
  song_id TEXT PRIMARY KEY,
  timing_points_json TEXT NOT NULL,
  hit_objects_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS beatmap_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  timing_points_json TEXT NOT NULL,
  hit_objects_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_beatmap_revisions_song_version
  ON beatmap_revisions (song_id, version DESC);
