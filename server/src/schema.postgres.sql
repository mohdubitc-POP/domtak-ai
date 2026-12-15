-- DomTak.ai Complete 41-Table Production PostgreSQL 16 Schema (Cloud SQL domtak-pg)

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
  media_sha256 TEXT,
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
  created_at TEXT NOT NULL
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
  weight REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 19. User Affinity Weights (80/20 Behavior Engine)
CREATE TABLE IF NOT EXISTS user_interest_weights (
  user_key TEXT NOT NULL,
  dimension_type TEXT NOT NULL,
  dimension_value TEXT NOT NULL,
  score REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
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
  created_at TEXT NOT NULL
);

-- 21. AI Series Episodes
CREATE TABLE IF NOT EXISTS series_episodes (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL,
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
  created_at TEXT NOT NULL,
  FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
);

-- 22. Series Continue Watching Progress
CREATE TABLE IF NOT EXISTS watch_progress (
  user_key TEXT NOT NULL,
  episode_id TEXT NOT NULL,
  series_id TEXT NOT NULL,
  progress_sec INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 24,
  completed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_key, episode_id)
);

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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 24. DomTak Creator Studio v3.0 Persistent Projects (Draft-first Workspace -> One-Click Publish)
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

-- 25. Creator Credits Wallets (100 Credits = $1.00 USD)
CREATE TABLE IF NOT EXISTS credit_wallets (
  user_id TEXT PRIMARY KEY,
  balance_credits INTEGER NOT NULL DEFAULT 500,
  lifetime_purchased_credits INTEGER NOT NULL DEFAULT 0,
  lifetime_spent_credits INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'starter',
  updated_at TEXT NOT NULL
);

-- 26. Credits Ledger & Exact Real API/GPU Cost Tracking (for Live P&L Margin)
CREATE TABLE IF NOT EXISTS credit_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  project_id TEXT,
  action_type TEXT NOT NULL,
  credits_delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  estimated_api_cost_usd REAL NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'domtak',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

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

-- 28. Dynamic Admin Credit Packs (ZERO hardcoded packs — managed in Admin Dashboard)
CREATE TABLE IF NOT EXISTS admin_credit_packs (
  id TEXT PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  credits INTEGER NOT NULL,
  price_usd REAL NOT NULL,
  badge_en TEXT NOT NULL DEFAULT '',
  badge_ar TEXT NOT NULL DEFAULT '',
  is_popular INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 29. Dynamic Admin Service Pricing (ZERO hardcoded prices — managed in Admin Dashboard)
CREATE TABLE IF NOT EXISTS admin_service_pricing (
  action_type TEXT PRIMARY KEY,
  label_en TEXT NOT NULL,
  label_ar TEXT NOT NULL,
  credits INTEGER NOT NULL,
  api_cost_usd REAL NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'domtak',
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- 30. Dynamic Admin Discounts & Promo Codes (managed in Admin Dashboard)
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

-- 32. Encrypted Admin Secrets Vault (AES-256-GCM — Stripe, Company WhatsApp OTP, Wise, SMTP)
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

-- 33. Dynamic Platform Settings (ZERO hardcoded numbers — thresholds, taxes, transfer fees)
CREATE TABLE IF NOT EXISTS admin_settings (
  setting_key TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  label_en TEXT NOT NULL,
  label_ar TEXT NOT NULL,
  value_text TEXT NOT NULL,
  value_type TEXT NOT NULL DEFAULT 'number',
  updated_at TEXT NOT NULL
);

-- 34. User 2FA Security (WhatsApp OTP + Email OTP — No Google Authenticator required)
CREATE TABLE IF NOT EXISTS user_security_2fa (
  user_id TEXT PRIMARY KEY,
  phone_number TEXT DEFAULT '',
  twofa_enabled INTEGER NOT NULL DEFAULT 0,
  twofa_method TEXT NOT NULL DEFAULT 'whatsapp',
  pending_code TEXT DEFAULT '',
  pending_expires_at TEXT,
  updated_at TEXT NOT NULL
);

-- 35. Creator Bank Accounts (IBAN/SWIFT + Gemini Vision IBAN Certificate Match) & Tax Forms (W-8BEN / W-9)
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

-- 37. User Audience & Interest Profiles (Behavior Brain — Implicit + Optional Explicit)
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

-- 38. Ad Campaign Demographic & Interest Targeting (extends ad_campaigns)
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

-- 39. Ad Impression, Click, Skip & Hide Log (Anti-Fatigue & Frequency Capping)
CREATE TABLE IF NOT EXISTS ad_impression_log (
  id TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  placement TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'impression',
  relevance_score REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 40. CINA Director Reference Asset Packs (Persistent ZIP / @ref Assets + Audio)
CREATE TABLE IF NOT EXISTS cina_packs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'demo-creator',
  pack_dir TEXT NOT NULL,
  assets_json TEXT NOT NULL DEFAULT '[]',
  audio_asset_json TEXT,
  prompts_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

-- 41. CINA Director Production Batches (Persistent Storyboard, Shots, Sync & Master MP4)
CREATE TABLE IF NOT EXISTS cina_batches (
  id TEXT PRIMARY KEY,
  pack_id TEXT,
  user_id TEXT NOT NULL DEFAULT 'demo-creator',
  title_ar TEXT NOT NULL DEFAULT '',
  title_en TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'music_video',
  aspect_ratio TEXT NOT NULL DEFAULT '16:9',
  status TEXT NOT NULL DEFAULT 'running',
  stage TEXT NOT NULL DEFAULT 'rendering_shots',
  stage_label_ar TEXT NOT NULL DEFAULT '',
  progress INTEGER NOT NULL DEFAULT 0,
  shots_json TEXT NOT NULL DEFAULT '[]',
  master_video_url TEXT,
  error TEXT,
  started_at BIGINT NOT NULL,
  finished_at BIGINT,
  updated_at TEXT NOT NULL
);

-- 42. Character Identity LoRA Training Jobs
CREATE TABLE IF NOT EXISTS character_lora_jobs (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL,
  trigger_token TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  prompt TEXT NOT NULL DEFAULT '',
  source_photos_json TEXT NOT NULL DEFAULT '[]',
  angle_sheet_json TEXT NOT NULL DEFAULT '[]',
  motion_clips_json TEXT NOT NULL DEFAULT '[]',
  lora_path TEXT,
  identifai_asset_id TEXT,
  train_call_id TEXT,
  rules_accepted INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 43. Character Sandbox Media Vault (Audio & Talking Video Takes + Promote-to-CINA Flag)
CREATE TABLE IF NOT EXISTS character_media_vault (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  modal_path TEXT,
  source TEXT NOT NULL DEFAULT 'capsule',
  promoted_to_cina INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 44. CINA Director Hierarchical Projects & Episodes
CREATE TABLE IF NOT EXISTS cina_projects (
  id TEXT PRIMARY KEY,
  owner_artist_id TEXT,
  project_type TEXT NOT NULL DEFAULT 'music_video',
  title TEXT NOT NULL,
  season_num INTEGER NOT NULL DEFAULT 1,
  episode_num INTEGER NOT NULL DEFAULT 1,
  episode_title TEXT NOT NULL DEFAULT '',
  character_artist_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 45. DomTak AI Music Studio Reusable Style Presets (Linked to Artist / Studio)
CREATE TABLE IF NOT EXISTS lyria_style_presets (
  id TEXT PRIMARY KEY,
  artist_id TEXT,
  name TEXT NOT NULL,
  genre TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT 'Emotional',
  bpm INTEGER NOT NULL DEFAULT 100,
  vocal_profile TEXT NOT NULL DEFAULT 'warm_female',
  instruments_json TEXT NOT NULL DEFAULT '[]',
  instrumental_only INTEGER NOT NULL DEFAULT 0,
  negative_prompt TEXT NOT NULL DEFAULT '',
  style_prompt TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 46. DomTak AI Music Studio Generated Songs Vault (Linked to Artist & Style Preset)
CREATE TABLE IF NOT EXISTS lyria_song_generations (
  id TEXT PRIMARY KEY,
  artist_id TEXT NOT NULL,
  artist_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  model_id TEXT NOT NULL DEFAULT 'lyria-3-pro-preview',
  style_preset_id TEXT,
  prompt_compiled TEXT NOT NULL,
  lyrics TEXT NOT NULL DEFAULT '',
  negative_prompt TEXT NOT NULL DEFAULT '',
  instrumental_only INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 120,
  audio_url TEXT,
  cover_url TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  vault_state TEXT NOT NULL DEFAULT 'draft',
  pinned INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL
);

-- 47. Studio Visual & Reference Assets Vault (30-Day Draft Auto-Expiry Unless Pinned)
CREATE TABLE IF NOT EXISTS studio_visual_assets (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL DEFAULT 'demo-creator',
  title TEXT NOT NULL,
  image_url TEXT NOT NULL,
  aspect_ratio TEXT NOT NULL DEFAULT '16:9',
  prompt TEXT NOT NULL DEFAULT '',
  text_overlay_json TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL
);

-- 48. CINA Cinema Audio Assets Vault (Film/Series/Scene Soundtracks & Foley SFX)
CREATE TABLE IF NOT EXISTS studio_audio_assets (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL DEFAULT 'demo-creator',
  project_id TEXT,
  asset_type TEXT NOT NULL DEFAULT 'sfx',
  scope TEXT NOT NULL DEFAULT 'scene',
  shot_number INTEGER,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL DEFAULT '',
  mood TEXT NOT NULL DEFAULT '',
  audio_url TEXT NOT NULL,
  local_path TEXT,
  duration_sec REAL NOT NULL DEFAULT 5,
  start_offset_sec REAL NOT NULL DEFAULT 0,
  volume REAL NOT NULL DEFAULT 0.8,
  engine TEXT NOT NULL DEFAULT 'fal-sfx',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 49. Unified CINA Conversational Workspace Chat History
CREATE TABLE IF NOT EXISTS cina_chat_messages (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL DEFAULT 'demo-creator',
  project_id TEXT,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  voice_url TEXT,
  actions_json TEXT,
  attachments_json TEXT,
  created_at TEXT NOT NULL
);

-- =========================================================================
-- Idempotent Schema Parity Migrations (Matches SQLite ALTER TABLE columns)
-- =========================================================================
ALTER TABLE artists ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS banner_url TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS creator_category TEXT NOT NULL DEFAULT 'singer';
ALTER TABLE artists ADD COLUMN IF NOT EXISTS social_links_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE artists ADD COLUMN IF NOT EXISTS lora_path TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS trailer_url TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS vocal_signature_prompt TEXT NOT NULL DEFAULT '';
ALTER TABLE artists ADD COLUMN IF NOT EXISTS voice_ref_url TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS voice_ref_modal_path TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS voice_dialect TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS voice_engine TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS voice_capsule_path TEXT;

ALTER TABLE cina_projects ADD COLUMN IF NOT EXISTS blueprint_json TEXT;

ALTER TABLE tracks ADD COLUMN IF NOT EXISTS identifai_asset_id TEXT;
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS hashtags TEXT NOT NULL DEFAULT '';
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS lyrics TEXT NOT NULL DEFAULT '';
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public';
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS scheduled_at TEXT;
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS comments_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS is_made_for_kids INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS album_id TEXT;
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS track_number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_id TEXT;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_creator_reply INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_hidden INTEGER NOT NULL DEFAULT 0;

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS track_isrc TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS whitelist_tiktok TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS whitelist_instagram TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS whitelist_facebook TEXT NOT NULL DEFAULT '';

ALTER TABLE ad_campaigns ADD COLUMN IF NOT EXISTS advertiser_id TEXT;

ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'creator';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS company_legal_name TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS company_domain TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS corporate_email TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS commercial_reg_number TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS tax_id TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS isrc_prefix TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS representative_role TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS verified_email TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS two_fa_method TEXT NOT NULL DEFAULT '';
ALTER TABLE kyc_verifications ADD COLUMN IF NOT EXISTS two_fa_phone TEXT NOT NULL DEFAULT '';
