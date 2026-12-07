-- DomTak.ai Production PostgreSQL Schema (GCP Cloud SQL / AlloyDB / Neon Ready)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('listener', 'artist', 'label', 'admin')),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'United States',
  legal_entity_name TEXT,
  roster_size TEXT,
  payout_currency TEXT NOT NULL DEFAULT 'USD',
  persona_category TEXT,
  subscription_tier TEXT NOT NULL DEFAULT 'free' CHECK (subscription_tier IN ('free', 'domtak_audio', 'domtak_full', 'domtak_plus')),
  artist_id TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending_link',
  external_identity_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS artists (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  handle TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('ai_persona', 'human_artist', 'digital_twin', 'ai_label')),
  label_id TEXT REFERENCES artists(id) ON DELETE SET NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_gradient TEXT NOT NULL,
  genre TEXT NOT NULL DEFAULT 'Pop',
  followers_count INTEGER NOT NULL DEFAULT 0,
  monthly_listeners INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'pending_link',
  external_identity_id TEXT,
  royalty_balance_usd NUMERIC(12, 4) NOT NULL DEFAULT 0,
  tips_balance_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
  licenses_balance_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
  paid_out_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS releases (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  release_type TEXT NOT NULL DEFAULT 'Single' CHECK (release_type IN ('Single', 'EP', 'Album')),
  cover_url TEXT,
  cover_gradient TEXT NOT NULL,
  upc_code TEXT,
  copyright_line TEXT,
  genre TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'English',
  release_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY,
  release_id TEXT REFERENCES releases(id) ON DELETE SET NULL,
  artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  artist_name TEXT NOT NULL,
  title TEXT NOT NULL,
  genre TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Music Video',
  release_type TEXT NOT NULL DEFAULT 'Single',
  language TEXT NOT NULL DEFAULT 'English',
  explicit BOOLEAN NOT NULL DEFAULT FALSE,
  isrc TEXT NOT NULL UNIQUE,
  media_sha256 TEXT UNIQUE,
  duration_sec INTEGER NOT NULL DEFAULT 30,
  audio_url TEXT NOT NULL,
  video_url TEXT,
  hls_url TEXT,
  has_video BOOLEAN NOT NULL DEFAULT FALSE,
  cover_url TEXT,
  cover_gradient TEXT NOT NULL,
  plays_count BIGINT NOT NULL DEFAULT 0,
  likes_count BIGINT NOT NULL DEFAULT 0,
  is_ai_generated BOOLEAN NOT NULL DEFAULT TRUE,
  tool_used TEXT NOT NULL DEFAULT 'Original Synthetic Pipeline',
  human_contribution TEXT NOT NULL DEFAULT 'Curated & Mastered by Creator',
  commercial_rights_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  originality_check_passed BOOLEAN NOT NULL DEFAULT TRUE,
  ai_moderation_status TEXT NOT NULL DEFAULT 'approved',
  license_price_usd NUMERIC(10, 2) NOT NULL DEFAULT 29,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS royalty_splits (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL,
  recipient_email TEXT,
  role_label TEXT NOT NULL,
  share_percent NUMERIC(5, 2) NOT NULL CHECK (share_percent > 0 AND share_percent <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (playlist_id, track_id)
);

CREATE TABLE IF NOT EXISTS follows (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, artist_id)
);

CREATE TABLE IF NOT EXISTS track_likes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, track_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  timestamp_sec INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS play_events (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  mode TEXT NOT NULL DEFAULT 'audio' CHECK (mode IN ('audio', 'video', 'car_mode')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('fan_tip', 'sync_license', 'subscription')),
  track_id TEXT,
  track_title TEXT,
  artist_id TEXT,
  buyer_user_id TEXT,
  buyer_name TEXT NOT NULL,
  amount_usd NUMERIC(10, 2) NOT NULL,
  creator_share_usd NUMERIC(10, 2) NOT NULL,
  platform_fee_usd NUMERIC(10, 2) NOT NULL,
  license_certificate_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  amount_usd NUMERIC(10, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  method TEXT NOT NULL DEFAULT 'Stripe Connect',
  status TEXT NOT NULL DEFAULT 'pending_processing' CHECK (status IN ('pending_processing', 'paid', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS takedown_reports (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  reporter_email TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open_48h_sla',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id TEXT PRIMARY KEY,
  advertiser_name TEXT NOT NULL,
  campaign_title TEXT NOT NULL,
  ad_format TEXT NOT NULL CHECK (ad_format IN ('audio_car', 'video_preroll', 'display_banner')),
  target_genre TEXT NOT NULL DEFAULT 'All',
  target_country TEXT NOT NULL DEFAULT 'Global',
  budget_usd NUMERIC(10, 2) NOT NULL DEFAULT 100,
  cpm_usd NUMERIC(10, 2) NOT NULL DEFAULT 6.5,
  impressions BIGINT NOT NULL DEFAULT 0,
  clicks BIGINT NOT NULL DEFAULT 0,
  click_url TEXT NOT NULL,
  creative_headline TEXT NOT NULL,
  creative_media_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ad_api_keys (
  id TEXT PRIMARY KEY,
  partner_name TEXT NOT NULL,
  api_key TEXT NOT NULL UNIQUE,
  requests_count BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist_id);
CREATE INDEX IF NOT EXISTS idx_tracks_sha256 ON tracks(media_sha256);
CREATE INDEX IF NOT EXISTS idx_play_events_track ON play_events(track_id);
CREATE INDEX IF NOT EXISTS idx_ads_active ON ad_campaigns(status, ad_format);

-- 17. Taks (Short-Form Vertical Videos 9:16 — neutral name: short_videos)
CREATE TABLE IF NOT EXISTS short_videos (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  title TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  caption_ar TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL,
  hls_url TEXT,
  poster_url TEXT,
  category TEXT NOT NULL DEFAULT 'AI Comedy Sketches',
  mood TEXT NOT NULL DEFAULT 'Entertaining',
  language TEXT NOT NULL DEFAULT 'Arabic',
  tags TEXT NOT NULL DEFAULT '',
  linked_track_id TEXT,
  linked_series_id TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 24,
  views_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0,
  replays_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. Behavior Signals for Taks Recommendation Engine
CREATE TABLE IF NOT EXISTS user_behavior_events (
  id TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'short_video',
  content_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  watch_ms INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  weight DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. User Affinity Weights (80/20 Behavior Engine)
CREATE TABLE IF NOT EXISTS user_interest_weights (
  user_key TEXT NOT NULL,
  dimension_type TEXT NOT NULL,
  dimension_value TEXT NOT NULL,
  score DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_key, dimension_type, dimension_value)
);

-- 20. AI Series (Shows)
CREATE TABLE IF NOT EXISTS series (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  title TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  description TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  poster_url TEXT,
  banner_url TEXT,
  cover_gradient TEXT NOT NULL DEFAULT 'from-violet-700 via-indigo-900 to-zinc-950',
  genre TEXT NOT NULL DEFAULT 'AI Sci-Fi Drama',
  genre_ar TEXT NOT NULL DEFAULT 'خيال علمي ودراما AI',
  language TEXT NOT NULL DEFAULT 'Arabic',
  release_year INTEGER NOT NULL DEFAULT 2026,
  total_seasons INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. AI Series Episodes
CREATE TABLE IF NOT EXISTS series_episodes (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL DEFAULT 1,
  episode_number INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  description_ar TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL,
  hls_url TEXT,
  thumbnail_url TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 24,
  plays_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. Series Continue Watching Progress
CREATE TABLE IF NOT EXISTS watch_progress (
  user_key TEXT NOT NULL,
  episode_id TEXT NOT NULL,
  series_id TEXT NOT NULL,
  progress_sec INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 24,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_key, episode_id)
);

CREATE INDEX IF NOT EXISTS idx_taks_category ON short_videos(category);
CREATE INDEX IF NOT EXISTS idx_behavior_user ON user_behavior_events(user_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_series_episodes ON series_episodes(series_id, season_number, episode_number);

-- 23. DomTak Media Engine Production Jobs (Series, Films, Taks, Live Stage -> Modal)
CREATE TABLE IF NOT EXISTS media_jobs (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  job_type TEXT NOT NULL CHECK(job_type IN ('image', 'video', 'stems', 'train_lora', 'series_scene', 'live_stage_kit')),
  target_type TEXT NOT NULL DEFAULT 'general',
  target_id TEXT,
  prompt_raw TEXT NOT NULL DEFAULT '',
  compiled_flux_prompt TEXT,
  compiled_ltx_prompt TEXT,
  stage_preset TEXT NOT NULL DEFAULT 'arena_neon',
  outfit TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'queued',
  modal_call_id TEXT,
  output_url TEXT,
  result_json TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_jobs_creator ON media_jobs(creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_projects (
  id TEXT PRIMARY KEY,
  artist_id TEXT,
  creator_name TEXT NOT NULL DEFAULT 'DomTak Creator',
  format TEXT NOT NULL DEFAULT 'music_video',
  title TEXT NOT NULL,
  title_ar TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  cover_url TEXT,
  audio_url TEXT,
  video_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  published_ref_type TEXT,
  published_ref_id TEXT,
  credits_spent INTEGER NOT NULL DEFAULT 0,
  effects_json TEXT NOT NULL DEFAULT '{}',
  plan_json TEXT NOT NULL DEFAULT '{}',
  chat_history_json TEXT NOT NULL DEFAULT '[]',
  episodes_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creator_projects_updated ON creator_projects(updated_at DESC);

-- 25. Creator Credits Wallets (100 Credits = $1.00 USD)
CREATE TABLE IF NOT EXISTS credit_wallets (
  user_id TEXT PRIMARY KEY,
  balance_credits INTEGER NOT NULL DEFAULT 500,
  lifetime_purchased_credits INTEGER NOT NULL DEFAULT 0,
  lifetime_spent_credits INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'starter',
  updated_at TEXT NOT NULL
);

-- 26. Credits Ledger & Exact Real API/GPU Cost Tracking
CREATE TABLE IF NOT EXISTS credit_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT,
  action_type TEXT NOT NULL,
  credits_delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  estimated_api_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'domtak',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_user ON credit_ledger(user_id, created_at DESC);

-- 27. Creator KYC & Voice/Likeness Consent Verification
CREATE TABLE IF NOT EXISTS kyc_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  full_legal_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Jordan',
  id_document_type TEXT NOT NULL DEFAULT 'national_id',
  id_document_last4 TEXT DEFAULT '',
  id_front_url TEXT DEFAULT '',
  selfie_url TEXT DEFAULT '',
  voice_consent_signed INTEGER NOT NULL DEFAULT 0,
  voice_consent_phrase TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_review',
  reviewer_note TEXT DEFAULT '',
  submitted_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_kyc_user ON kyc_verifications(user_id, submitted_at DESC);

-- 28. Dynamic Admin Credit Packs
CREATE TABLE IF NOT EXISTS admin_credit_packs (
  id TEXT PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  credits INTEGER NOT NULL,
  price_usd DOUBLE PRECISION NOT NULL,
  badge_en TEXT NOT NULL DEFAULT '',
  badge_ar TEXT NOT NULL DEFAULT '',
  is_popular INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 29. Dynamic Admin Service Pricing
CREATE TABLE IF NOT EXISTS admin_service_pricing (
  action_type TEXT PRIMARY KEY,
  label_en TEXT NOT NULL,
  label_ar TEXT NOT NULL,
  credits INTEGER NOT NULL,
  api_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'domtak',
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- 30. Dynamic Admin Discounts & Promo Codes
CREATE TABLE IF NOT EXISTS admin_discounts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  description_en TEXT NOT NULL DEFAULT '',
  description_ar TEXT NOT NULL DEFAULT '',
  discount_percent INTEGER NOT NULL DEFAULT 0,
  bonus_credits INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 1000,
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  created_at TEXT NOT NULL
);

-- 31. Email OTP Verification Codes (Auto-Login After Code Confirmation)
CREATE TABLE IF NOT EXISTS email_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  code TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_verifications_email ON email_verifications(email, created_at DESC);

-- 32. Encrypted Admin Secrets Vault (AES-256-GCM)
CREATE TABLE IF NOT EXISTS admin_secrets (
  secret_key TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  label_en TEXT NOT NULL,
  label_ar TEXT NOT NULL,
  encrypted_value TEXT NOT NULL DEFAULT '',
  masked_preview TEXT NOT NULL DEFAULT '',
  is_secret INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- 33. Dynamic Platform Settings
CREATE TABLE IF NOT EXISTS admin_settings (
  setting_key TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  label_en TEXT NOT NULL,
  label_ar TEXT NOT NULL,
  value_text TEXT NOT NULL,
  value_type TEXT NOT NULL DEFAULT 'number',
  updated_at TEXT NOT NULL
);

-- 34. User 2FA Security (WhatsApp OTP + Email OTP)
CREATE TABLE IF NOT EXISTS user_security_2fa (
  user_id TEXT PRIMARY KEY,
  phone_number TEXT DEFAULT '',
  twofa_enabled INTEGER NOT NULL DEFAULT 0,
  twofa_method TEXT NOT NULL DEFAULT 'whatsapp',
  pending_code TEXT DEFAULT '',
  pending_expires_at TEXT,
  updated_at TEXT NOT NULL
);

-- 35. Creator Bank Accounts & Tax Forms (W-8BEN / W-9)
CREATE TABLE IF NOT EXISTS creator_payout_profiles (
  user_id TEXT PRIMARY KEY,
  tax_residency TEXT NOT NULL DEFAULT 'non_us',
  tax_form_type TEXT NOT NULL DEFAULT 'W-8BEN',
  tax_form_signed INTEGER NOT NULL DEFAULT 0,
  tax_id_last4 TEXT DEFAULT '',
  tax_signed_name TEXT DEFAULT '',
  tax_signed_at TEXT,
  payout_rail TEXT NOT NULL DEFAULT 'swift_iban',
  bank_name TEXT DEFAULT '',
  account_holder_name TEXT DEFAULT '',
  iban_or_account TEXT DEFAULT '',
  swift_bic TEXT DEFAULT '',
  bank_country TEXT DEFAULT '',
  iban_cert_url TEXT DEFAULT '',
  ai_match_status TEXT NOT NULL DEFAULT 'unverified',
  ai_match_note TEXT DEFAULT '',
  bank_status TEXT NOT NULL DEFAULT 'unverified',
  updated_at TEXT NOT NULL
);

-- 36. Admin Team Roles & Granular RBAC Permissions (100% DB-Driven)
CREATE TABLE IF NOT EXISTS admin_team_roles (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  admin_role TEXT NOT NULL DEFAULT 'support',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- 37. User Audience & Interest Profiles
CREATE TABLE IF NOT EXISTS user_audience_profiles (
  user_key TEXT PRIMARY KEY,
  age_band TEXT NOT NULL DEFAULT 'unknown',
  gender TEXT NOT NULL DEFAULT 'all',
  country TEXT NOT NULL DEFAULT 'Global',
  top_interests_json TEXT NOT NULL DEFAULT '[]',
  fast_skip_count INTEGER NOT NULL DEFAULT 0,
  total_watch_sec INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 38. Ad Campaign Demographic & Interest Targeting
CREATE TABLE IF NOT EXISTS ad_campaign_targeting (
  campaign_id TEXT PRIMARY KEY,
  target_age_bands TEXT NOT NULL DEFAULT 'All',
  target_gender TEXT NOT NULL DEFAULT 'All',
  target_interests TEXT NOT NULL DEFAULT 'All',
  placement TEXT NOT NULL DEFAULT 'taks_vertical',
  cta_label_ar TEXT NOT NULL DEFAULT 'اعرف المزيد',
  cta_label_en TEXT NOT NULL DEFAULT 'Learn More',
  max_daily_per_user INTEGER NOT NULL DEFAULT 2,
  updated_at TEXT NOT NULL
);

-- 39. Ad Impression, Click, Skip & Hide Log
CREATE TABLE IF NOT EXISTS ad_impression_log (
  id TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  placement TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'impression',
  relevance_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_imp_user ON ad_impression_log(user_key, campaign_id, created_at DESC);
