-- DomTak.ai Complete Relational Database Schema (SQLite / PostgreSQL compatible)
PRAGMA foreign_keys = ON;

-- 1. Unified Users Table (Listeners, Pro Artists, Record Labels, Admins)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('listener', 'artist', 'label', 'admin')),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'United States',
  legal_entity_name TEXT,
  roster_size TEXT,
  payout_currency TEXT NOT NULL DEFAULT 'USD',
  persona_category TEXT,
  subscription_tier TEXT NOT NULL DEFAULT 'free' CHECK(subscription_tier IN ('free', 'domtak_audio', 'domtak_full', 'domtak_plus')),
  artist_id TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending_link',
  external_identity_id TEXT,
  created_at TEXT NOT NULL
);

-- 2. Artists, AI Personas & Record Labels
CREATE TABLE IF NOT EXISTS artists (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT,
  name TEXT NOT NULL,
  handle TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK(account_type IN ('ai_persona', 'human_artist', 'digital_twin', 'ai_label')),
  label_id TEXT,
  bio TEXT NOT NULL DEFAULT '',
  avatar_gradient TEXT NOT NULL,
  genre TEXT NOT NULL DEFAULT 'Pop',
  followers_count INTEGER NOT NULL DEFAULT 0,
  monthly_listeners INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'pending_link',
  external_identity_id TEXT,
  royalty_balance_usd REAL NOT NULL DEFAULT 0,
  tips_balance_usd REAL NOT NULL DEFAULT 0,
  licenses_balance_usd REAL NOT NULL DEFAULT 0,
  paid_out_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (label_id) REFERENCES artists(id) ON DELETE SET NULL
);

-- 3. Releases (Single / EP / Album Container with 1:1 Cover Standard)
CREATE TABLE IF NOT EXISTS releases (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL,
  title TEXT NOT NULL,
  release_type TEXT NOT NULL DEFAULT 'Single' CHECK(release_type IN ('Single', 'EP', 'Album')),
  cover_url TEXT,
  cover_gradient TEXT NOT NULL,
  upc_code TEXT,
  copyright_line TEXT,
  genre TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'English',
  release_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

-- 4. Tracks (Hybrid Audio-Only + Full Video + EU AI Act & USCO Metadata)
CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY,
  release_id TEXT,
  artist_id TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  title TEXT NOT NULL,
  genre TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Music Video',
  release_type TEXT NOT NULL DEFAULT 'Single',
  language TEXT NOT NULL DEFAULT 'English',
  explicit INTEGER NOT NULL DEFAULT 0,
  isrc TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 30,
  audio_url TEXT NOT NULL,
  video_url TEXT,
  hls_url TEXT,
  has_video INTEGER NOT NULL DEFAULT 0,
  cover_url TEXT,
  cover_gradient TEXT NOT NULL,
  plays_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0,
  is_ai_generated INTEGER NOT NULL DEFAULT 1,
  tool_used TEXT NOT NULL DEFAULT 'Original Synthetic Pipeline',
  human_contribution TEXT NOT NULL DEFAULT 'Curated & Mastered by Creator',
  commercial_rights_confirmed INTEGER NOT NULL DEFAULT 1,
  originality_check_passed INTEGER NOT NULL DEFAULT 1,
  license_price_usd REAL NOT NULL DEFAULT 29,
  created_at TEXT NOT NULL,
  FOREIGN KEY (release_id) REFERENCES releases(id) ON DELETE SET NULL,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

-- 5. Professional Royalty Splits (Multi-party creator/label splits totaling 100%)
CREATE TABLE IF NOT EXISTS royalty_splits (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_email TEXT,
  role_label TEXT NOT NULL,
  share_percent REAL NOT NULL CHECK(share_percent > 0 AND share_percent <= 100),
  created_at TEXT NOT NULL,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

-- 6. Listener Playlists
CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 7. Playlist Tracks (Join Table)
CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  added_at TEXT NOT NULL,
  PRIMARY KEY (playlist_id, track_id),
  FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

-- 8. Follows (Listeners following Artists or Labels)
CREATE TABLE IF NOT EXISTS follows (
  user_id TEXT NOT NULL,
  artist_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, artist_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

-- 9. Track Likes (Per-user unique likes)
CREATE TABLE IF NOT EXISTS track_likes (
  user_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, track_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

-- 10. Timed Track Comments (SoundCloud-style Community)
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  user_id TEXT,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  timestamp_sec INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

-- 11. Play Events (Powers Fan-Powered Royalties, Geo & Car Mode Analytics)
CREATE TABLE IF NOT EXISTS play_events (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  user_id TEXT,
  listener_name TEXT NOT NULL DEFAULT 'Listener',
  country TEXT NOT NULL DEFAULT 'Global',
  mode TEXT NOT NULL DEFAULT 'audio' CHECK(mode IN ('audio', 'video', 'car_mode')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

-- 12. Monetization Transactions (Tips, Sync Licenses, Subscriptions)
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('fan_tip', 'sync_license', 'subscription')),
  track_id TEXT,
  track_title TEXT,
  artist_id TEXT,
  buyer_user_id TEXT,
  buyer_name TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  creator_share_usd REAL NOT NULL,
  platform_fee_usd REAL NOT NULL,
  license_certificate_id TEXT,
  created_at TEXT NOT NULL
);

-- 13. Creator Payout Requests (Stripe Connect Ready)
CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL,
  user_id TEXT,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  method TEXT NOT NULL DEFAULT 'Stripe Connect',
  status TEXT NOT NULL DEFAULT 'pending_processing' CHECK(status IN ('pending_processing', 'paid', 'rejected')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
);

-- 14. DMCA & 48-Hour Takedown Compliance Reports
CREATE TABLE IF NOT EXISTS takedown_reports (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  reporter_email TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open_48h_sla',
  created_at TEXT NOT NULL,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

-- 15. Advertisers & Programmatic Ad Campaigns (Audio Car-Mode / Video / Display)
CREATE TABLE IF NOT EXISTS ad_campaigns (
  id TEXT PRIMARY KEY,
  advertiser_name TEXT NOT NULL,
  campaign_title TEXT NOT NULL,
  ad_format TEXT NOT NULL CHECK(ad_format IN ('audio_car', 'video_preroll', 'display_banner')),
  target_genre TEXT NOT NULL DEFAULT 'All',
  target_country TEXT NOT NULL DEFAULT 'Global',
  budget_usd REAL NOT NULL DEFAULT 100,
  cpm_usd REAL NOT NULL DEFAULT 6.5,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  click_url TEXT NOT NULL,
  creative_headline TEXT NOT NULL,
  creative_media_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused')),
  created_at TEXT NOT NULL
);

-- 16. Advertiser Programmatic API Keys
CREATE TABLE IF NOT EXISTS ad_api_keys (
  id TEXT PRIMARY KEY,
  partner_name TEXT NOT NULL,
  api_key TEXT NOT NULL UNIQUE,
  requests_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
