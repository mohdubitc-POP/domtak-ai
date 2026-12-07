import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { getSettingsMap } from './secretsSettings.js';
import { analyzeAudiencePersonaWithGemini } from './vertexBrain.js';

export const INTEREST_TAXONOMY = [
  { id: 'Cooking', en: 'Cooking & Food', ar: 'الطبخ والطعام' },
  { id: 'Music', en: 'Music & Concerts', ar: 'موسيقى وحفلات' },
  { id: 'Drama', en: 'AI Series & Drama', ar: 'مسلسلات ودراما' },
  { id: 'Comedy', en: 'Comedy & Sketches', ar: 'كوميديا وسكتشات' },
  { id: 'Tech', en: 'Tech & AI', ar: 'تقنية وذكاء اصطناعي' },
  { id: 'Sports', en: 'Sports & Fitness', ar: 'رياضة ولياقة' },
  { id: 'Fashion', en: 'Fashion & Beauty', ar: 'أزياء وجمال' },
  { id: 'Travel', en: 'Travel & Lifestyle', ar: 'سفر ولايف ستايل' },
  { id: 'Gaming', en: 'Gaming & Esports', ar: 'ألعاب' },
  { id: 'Business', en: 'Business & Finance', ar: 'أعمال ومال' },
  { id: 'Documentary', en: 'Documentary & Culture', ar: 'وثائقيات وثقافة' },
  { id: 'Family', en: 'Kids & Family', ar: 'عائلة وأطفال' }
];

export const AGE_BANDS = ['18-24', '25-34', '35-44', '45+'];

// Signal weight matrix (TikTok / YouTube Watch-Time & Skip standard)
const EVENT_WEIGHTS = {
  watch_complete: 5.0,
  rewatch: 8.0,
  like: 4.0,
  follow: 6.0,
  open_full: 10.0,
  share: 7.0,
  search: 3.0,
  fast_skip: -4.0,
  not_interested: -12.0
};

// Maps content categories/tags into canonical Interest IDs
export function inferInterestFromCategory(category = '', mood = '', tags = '') {
  const hay = `${category} ${mood} ${tags}`.toLowerCase();
  if (/cook|food|recipe|kitchen|طبخ|طعام|وصف/.test(hay)) return 'Cooking';
  if (/comedy|sketch|funny|كوميد|ضحك|سكتش/.test(hay)) return 'Comedy';
  if (/series|drama|sci-fi|film|مسلسل|دراما|فيلم/.test(hay)) return 'Drama';
  if (/tech|ai|cyber|code|تقني|ذكاء/.test(hay)) return 'Tech';
  if (/sport|gym|fit|football|رياض|لياق/.test(hay)) return 'Sports';
  if (/fashion|beauty|style|أزياء|جمال|موض/.test(hay)) return 'Fashion';
  if (/travel|trip|city|سفر|سياح/.test(hay)) return 'Travel';
  if (/game|gaming|esport|ألعاب|جيمنج/.test(hay)) return 'Gaming';
  if (/business|finance|startup|أعمال|مال|استثمار/.test(hay)) return 'Business';
  if (/doc|history|culture|وثائق|ثقاف/.test(hay)) return 'Documentary';
  if (/kid|family|animation|أطفال|عائل|قصص/.test(hay)) return 'Family';
  return 'Music';
}

export function ensureAudienceProfile(userKey = 'guest-default', country = 'Global') {
  const uk = String(userKey || 'guest-default').trim();
  let row = db.prepare('SELECT * FROM user_audience_profiles WHERE user_key = ?').get(uk);
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO user_audience_profiles (user_key, age_band, gender, country, top_interests_json, fast_skip_count, total_watch_sec, updated_at)
       VALUES (?, 'unknown', 'all', ?, '[]', 0, 0, ?)`
    ).run(uk, country || 'Global', now);
    row = db.prepare('SELECT * FROM user_audience_profiles WHERE user_key = ?').get(uk);
  }
  return row;
}

export function updateAudienceDemographics({ userKey, ageBand, gender, country, explicitInterests }) {
  const profile = ensureAudienceProfile(userKey, country || 'Global');
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE user_audience_profiles
     SET age_band = ?, gender = ?, country = ?, updated_at = ?
     WHERE user_key = ?`
  ).run(
    ageBand || profile.age_band,
    gender || profile.gender,
    country || profile.country,
    now,
    profile.user_key
  );

  // If user explicitly picked favorite interests, seed strong positive weights
  if (Array.isArray(explicitInterests) && explicitInterests.length > 0) {
    const upsert = db.prepare(
      `INSERT INTO user_interest_weights (user_key, dimension_type, dimension_value, score, updated_at)
       VALUES (?, 'interest', ?, 10.0, ?)
       ON CONFLICT(user_key, dimension_type, dimension_value)
       DO UPDATE SET score = MAX(user_interest_weights.score, 10.0), updated_at = excluded.updated_at`
    );
    for (const interest of explicitInterests) {
      upsert.run(profile.user_key, String(interest), now);
    }
    refreshTopInterests(profile.user_key);
  }
  return getAudienceProfile(profile.user_key);
}

function refreshTopInterests(userKey) {
  const rows = db
    .prepare(
      `SELECT dimension_value AS interest, ROUND(score, 2) AS score
       FROM user_interest_weights
       WHERE user_key = ? AND dimension_type = 'interest' AND score > 0
       ORDER BY score DESC
       LIMIT 6`
    )
    .all(userKey);
  db.prepare('UPDATE user_audience_profiles SET top_interests_json = ?, updated_at = ? WHERE user_key = ?').run(
    JSON.stringify(rows),
    new Date().toISOString(),
    userKey
  );
  return rows;
}

export function getAudienceProfile(userKey = 'guest-default') {
  const row = ensureAudienceProfile(userKey);
  const weights = db
    .prepare(
      `SELECT dimension_type, dimension_value, ROUND(score, 2) AS score
       FROM user_interest_weights
       WHERE user_key = ?
       ORDER BY score DESC
       LIMIT 20`
    )
    .all(row.user_key);
  let topInterests = [];
  try {
    topInterests = JSON.parse(row.top_interests_json || '[]');
  } catch {
    topInterests = [];
  }
  return {
    userKey: row.user_key,
    ageBand: row.age_band,
    gender: row.gender,
    country: row.country,
    topInterests,
    fastSkipCount: row.fast_skip_count,
    totalWatchSec: row.total_watch_sec,
    weights,
    updatedAt: row.updated_at
  };
}

/**
 * Records a live behavioral signal from Taks, Series, Videos, or Music and updates the user's interest vector.
 */
export function recordBehaviorSignal({
  userKey = 'guest-default',
  contentType = 'short_video',
  contentId = '',
  eventType = 'watch_complete',
  watchMs = 0,
  durationMs = 0,
  category = '',
  mood = '',
  tags = '',
  creatorId = '',
  country = 'Global'
}) {
  const profile = ensureAudienceProfile(userKey, country);
  const now = new Date().toISOString();

  // Compute dynamic weight (fast skip < 2s is negative; > 80% watch is strong positive)
  let effectiveEvent = eventType;
  if (eventType === 'watch' && durationMs > 0) {
    const ratio = watchMs / durationMs;
    if (watchMs < 2000 && ratio < 0.2) effectiveEvent = 'fast_skip';
    else if (ratio >= 0.8) effectiveEvent = 'watch_complete';
  }
  const weight = EVENT_WEIGHTS[effectiveEvent] ?? 1.0;

  db.prepare(
    `INSERT INTO user_behavior_events (id, user_key, content_type, content_id, event_type, watch_ms, duration_ms, weight, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `beh-${uuidv4().slice(0, 8)}`,
    profile.user_key,
    contentType,
    String(contentId),
    effectiveEvent,
    Math.round(Number(watchMs || 0)),
    Math.round(Number(durationMs || 0)),
    weight,
    now
  );

  const interest = inferInterestFromCategory(category, mood, tags);
  const dims = [['interest', interest]];
  if (category) dims.push(['category', String(category)]);
  if (mood) dims.push(['mood', String(mood)]);
  if (creatorId) dims.push(['creator', String(creatorId)]);

  const upsert = db.prepare(
    `INSERT INTO user_interest_weights (user_key, dimension_type, dimension_value, score, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_key, dimension_type, dimension_value)
     DO UPDATE SET score = MAX(-20, MIN(100, user_interest_weights.score + excluded.score)), updated_at = excluded.updated_at`
  );
  for (const [dType, dVal] of dims) {
    upsert.run(profile.user_key, dType, dVal, weight, now);
  }

  const addSec = Math.round(Number(watchMs || 0) / 1000);
  const skipInc = effectiveEvent === 'fast_skip' ? 1 : 0;
  db.prepare(
    `UPDATE user_audience_profiles
     SET total_watch_sec = total_watch_sec + ?, fast_skip_count = fast_skip_count + ?, country = CASE WHEN ? != 'Global' THEN ? ELSE country END, updated_at = ?
     WHERE user_key = ?`
  ).run(addSec, skipInc, country, country, now, profile.user_key);

  const topInterests = refreshTopInterests(profile.user_key);
  return { ok: true, effectiveEvent, weight, inferredInterest: interest, topInterests };
}

/**
 * 80/20 Self-Learning Personalized Feed Ranker (TikTok / YouTube / Meta Standard):
 * - Applies exponential Time-Decay (recent interests weigh more than 30-day-old ones)
 * - Adds Collaborative "Users Like You" boost from peers sharing the same top interest
 * - Injects 20% fresh exploration so the brain continuously discovers new tastes
 */
export function rankItemsForUser(userKey, items = []) {
  if (!items.length) return [];
  const uk = userKey || 'guest-default';
  const rows = db
    .prepare('SELECT dimension_type, dimension_value, score, updated_at FROM user_interest_weights WHERE user_key = ?')
    .all(uk);

  const nowMs = Date.now();
  const weightMap = new Map();
  let topUserInterest = null;
  let topUserInterestScore = 0;

  for (const r of rows) {
    const ageDays = Math.max(0, (nowMs - new Date(r.updated_at || nowMs).getTime()) / (1000 * 60 * 60 * 24));
    // Half-life ~14 days: fresh signals dominate, stale interests naturally fade
    const decay = Math.pow(0.5, ageDays / 14);
    const decayed = Number(r.score || 0) * decay;
    weightMap.set(`${r.dimension_type}:${r.dimension_value}`, decayed);
    if (r.dimension_type === 'interest' && decayed > topUserInterestScore) {
      topUserInterestScore = decayed;
      topUserInterest = r.dimension_value;
    }
  }

  // Collaborative Filtering: find secondary interests loved by peer users who share this user's #1 interest
  const peerBoostMap = new Map();
  if (topUserInterest) {
    const peerRows = db
      .prepare(
        `SELECT w2.dimension_value AS interest, AVG(w2.score) AS avg_score
         FROM user_interest_weights w1
         JOIN user_interest_weights w2 ON w1.user_key = w2.user_key
         WHERE w1.dimension_type = 'interest' AND w1.dimension_value = ? AND w1.score >= 5 AND w1.user_key != ?
           AND w2.dimension_type = 'interest' AND w2.dimension_value != ? AND w2.score > 0
         GROUP BY w2.dimension_value
         ORDER BY avg_score DESC
         LIMIT 4`
      )
      .all(topUserInterest, uk, topUserInterest);
    for (const p of peerRows) {
      peerBoostMap.set(p.interest, Math.min(8, Number(p.avg_score || 0) * 0.35));
    }
  }

  const scored = items.map((item, idx) => {
    const interest = inferInterestFromCategory(item.category || item.genre || '', item.mood || '', item.tags || '');
    const sInterest = weightMap.get(`interest:${interest}`) || 0;
    const sCat = weightMap.get(`category:${item.category || item.genre || ''}`) || 0;
    const sCreator = weightMap.get(`creator:${item.creator_id || item.artist_id || ''}`) || 0;
    const sPeer = peerBoostMap.get(interest) || 0;
    const exploreBoost = idx % 5 === 4 ? 6.0 : 0;
    const totalScore = sInterest * 1.4 + sCat * 1.0 + sCreator * 1.2 + sPeer + exploreBoost;
    return { item, score: totalScore };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.item);
}

/**
 * Self-Evolving AI Persona Brain (Gemini 3.8 Flash — ~$0.0005/run):
 * Synthesizes a user's recent watch events, skips, and interest weights into a living Audience Persona
 * (inferred age band, lifestyle clusters, high-intent ad categories, & next content recommendations).
 */
export async function evolveUserPersonaWithAI(userKey = 'guest-default') {
  const profile = getAudienceProfile(userKey);
  const recentEvents = db
    .prepare(
      `SELECT content_type, event_type, watch_ms, duration_ms, weight, created_at
       FROM user_behavior_events
       WHERE user_key = ?
       ORDER BY created_at DESC
       LIMIT 25`
    )
    .all(profile.userKey);

  const aiPersona = await analyzeAudiencePersonaWithGemini({
    profile,
    recentEvents
  });

  if (aiPersona?.inferredAgeBand && profile.ageBand === 'unknown') {
    db.prepare('UPDATE user_audience_profiles SET age_band = ?, updated_at = ? WHERE user_key = ?').run(
      String(aiPersona.inferredAgeBand),
      new Date().toISOString(),
      profile.userKey
    );
  }
  return { ok: true, profile: getAudienceProfile(profile.userKey), aiPersona };
}

/**
 * Platform-Wide Audience & Ad Intelligence Snapshot (for Admin / Advertisers)
 */
export function getPlatformAudienceInsights() {
  const topInterests = db
    .prepare(
      `SELECT dimension_value AS interest, COUNT(DISTINCT user_key) AS users, ROUND(SUM(score), 1) AS total_score
       FROM user_interest_weights
       WHERE dimension_type = 'interest' AND score > 0
       GROUP BY dimension_value
       ORDER BY total_score DESC
       LIMIT 12`
    )
    .all();

  const adStats = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END), 0) AS impressions,
         COALESCE(SUM(CASE WHEN event_type = 'click' THEN 1 ELSE 0 END), 0) AS clicks,
         COALESCE(SUM(CASE WHEN event_type = 'hide' THEN 1 ELSE 0 END), 0) AS hides,
         ROUND(AVG(CASE WHEN event_type = 'impression' THEN relevance_score END), 1) AS avg_relevance
       FROM ad_impression_log`
    )
    .get();

  const totalProfiles = db.prepare('SELECT COUNT(*) AS c FROM user_audience_profiles').get()?.c || 0;
  return { totalProfiles, topInterests, adStats };
}

/**
 * Targeted Non-Intrusive Ad Brain (Interest + Age + Gender + Country + Strict Anti-Fatigue):
 * - 0 ads for paid subscribers
 * - Respects Admin-configured grace window, item gap, daily frequency cap, cooldown, & relevance floor
 * - NEVER shows an irrelevant or hidden ad!
 */
export function selectTargetedAd({
  userKey = 'guest-default',
  subscriptionTier = 'free',
  sessionAgeSec = 120,
  itemsSinceLastAd = 6,
  placement = 'taks_vertical', // 'taks_vertical' | 'video_preroll' | 'audio_car' | 'discovery_card'
  country = 'Global',
  currentCategory = ''
}) {
  const cfg = getSettingsMap();

  // 1. Paid subscribers = ZERO ads
  if (subscriptionTier && subscriptionTier !== 'free') {
    return { showAd: false, reason: 'paid_subscriber_ad_free', ad: null };
  }

  // 2. Dynamic Grace Window (default 60s)
  const graceSec = Number(cfg.ad_grace_window_sec ?? 60);
  if (Number(sessionAgeSec) < graceSec) {
    return { showAd: false, reason: `grace_window_${graceSec}s`, ad: null };
  }

  // 3. Dynamic Item Gap (anti-annoyance pacing)
  const requiredGap = placement === 'taks_vertical' ? Number(cfg.ad_gap_taks ?? 6) : Number(cfg.ad_gap_tracks ?? 4);
  if (Number(itemsSinceLastAd) < requiredGap) {
    return { showAd: false, reason: `wait_${requiredGap - Number(itemsSinceLastAd)}_more_items`, ad: null };
  }

  const profile = getAudienceProfile(userKey);
  const userCountry = country !== 'Global' ? country : profile.country || 'Global';
  const userInterestSet = new Set(profile.topInterests.map((i) => i.interest));
  if (currentCategory) userInterestSet.add(inferInterestFromCategory(currentCategory));

  // Map placement to compatible ad_format
  const formatFilter =
    placement === 'audio_car'
      ? ['audio_car']
      : placement === 'discovery_card'
      ? ['display_banner', 'video_preroll']
      : ['video_preroll', 'display_banner'];

  const campaigns = db
    .prepare(
      `SELECT c.*, t.target_age_bands, t.target_gender, t.target_interests, t.placement AS target_placement,
              t.cta_label_ar, t.cta_label_en, t.max_daily_per_user
       FROM ad_campaigns c
       LEFT JOIN ad_campaign_targeting t ON t.campaign_id = c.id
       WHERE c.status = 'active'`
    )
    .all()
    .filter((c) => formatFilter.includes(c.ad_format));

  if (!campaigns.length) {
    return { showAd: false, reason: 'no_active_campaigns', ad: null };
  }

  const maxDailyDefault = Number(cfg.ad_max_same_per_day ?? 2);
  const cooldownMin = Number(cfg.ad_min_cooldown_min ?? 45);
  const minRelevance = Number(cfg.ad_min_relevance_score ?? 20);
  const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const cooldownIso = new Date(Date.now() - cooldownMin * 60 * 1000).toISOString();

  let best = null;
  let bestScore = -1;

  for (const c of campaigns) {
    // Check if user hid this ad
    const hidden = db
      .prepare("SELECT 1 FROM ad_impression_log WHERE user_key = ? AND campaign_id = ? AND event_type = 'hide' LIMIT 1")
      .get(profile.userKey, c.id);
    if (hidden) continue;

    // Check 24h daily cap for same ad
    const dailyCount =
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM ad_impression_log WHERE user_key = ? AND campaign_id = ? AND event_type = 'impression' AND created_at >= ?"
        )
        .get(profile.userKey, c.id, dayAgoIso)?.cnt || 0;
    const cap = Number(c.max_daily_per_user || maxDailyDefault);
    if (dailyCount >= cap) continue;

    // Check cooldown window for same ad
    const recentSame = db
      .prepare(
        "SELECT 1 FROM ad_impression_log WHERE user_key = ? AND campaign_id = ? AND event_type = 'impression' AND created_at >= ? LIMIT 1"
      )
      .get(profile.userKey, c.id, cooldownIso);
    if (recentSame) continue;

    // Compute Relevance Score (0–100)
    let score = 10; // Base active campaign score

    // Interest match (up to +50)
    const targetInterests = String(c.target_interests || 'All')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let matchedInterest = null;
    if (targetInterests.includes('All')) {
      score += 18;
    } else {
      for (const ti of targetInterests) {
        if (userInterestSet.has(ti)) {
          score += 50;
          matchedInterest = ti;
          break;
        }
      }
    }

    // Country match (up to +20)
    if (c.target_country === 'Global') score += 10;
    else if (c.target_country.toLowerCase() === userCountry.toLowerCase()) score += 20;
    else continue; // Strict country targeting!

    // Age band match (up to +15)
    const targetAges = String(c.target_age_bands || 'All')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (targetAges.includes('All') || profile.ageBand === 'unknown') {
      score += 8;
    } else if (targetAges.includes(profile.ageBand)) {
      score += 15;
    } else {
      continue; // Strict age targeting when age is known!
    }

    // Gender match (+5)
    const tg = String(c.target_gender || 'All').toLowerCase();
    if (tg === 'all' || profile.gender === 'all' || tg === profile.gender.toLowerCase()) {
      score += 5;
    } else {
      continue;
    }

    // CPM auction weight (+0 to +10)
    score += Math.min(10, Number(c.cpm_usd || 5) * 0.6);

    if (score > bestScore) {
      bestScore = score;
      best = { campaign: c, score: Math.round(score), matchedInterest };
    }
  }

  if (!best || best.score < minRelevance) {
    return { showAd: false, reason: 'no_relevant_non_fatigued_ad', ad: null };
  }

  // Log impression & increment campaign counter
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO ad_impression_log (id, user_key, campaign_id, placement, event_type, relevance_score, created_at)
     VALUES (?, ?, ?, ?, 'impression', ?, ?)`
  ).run(`imp-${uuidv4().slice(0, 8)}`, profile.userKey, best.campaign.id, placement, best.score, now);
  db.prepare('UPDATE ad_campaigns SET impressions = impressions + 1 WHERE id = ?').run(best.campaign.id);

  return {
    showAd: true,
    reason: best.matchedInterest ? `interest_matched_${best.matchedInterest}` : 'contextual_relevant_match',
    relevanceScore: best.score,
    matchedInterest: best.matchedInterest,
    placement,
    ad: {
      campaignId: best.campaign.id,
      advertiser: best.campaign.advertiser_name,
      title: best.campaign.campaign_title,
      format: best.campaign.ad_format,
      headline: best.campaign.creative_headline,
      creativeMediaUrl: best.campaign.creative_media_url || null,
      clickUrl: best.campaign.click_url,
      ctaLabelAr: best.campaign.cta_label_ar || 'اعرف المزيد',
      ctaLabelEn: best.campaign.cta_label_en || 'Learn More',
      cpmUsd: best.campaign.cpm_usd,
      targetInterests: best.campaign.target_interests || 'All',
      targetAgeBands: best.campaign.target_age_bands || 'All'
    }
  };
}

export function recordAdInteraction({ userKey = 'guest-default', campaignId, placement = 'taks_vertical', eventType = 'click' }) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO ad_impression_log (id, user_key, campaign_id, placement, event_type, relevance_score, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(`imp-${uuidv4().slice(0, 8)}`, userKey, campaignId, placement, eventType, now);

  if (eventType === 'click') {
    db.prepare('UPDATE ad_campaigns SET clicks = clicks + 1 WHERE id = ?').run(campaignId);
  }
  return { ok: true, eventType };
}
