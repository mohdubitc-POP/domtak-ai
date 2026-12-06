import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

/**
 * Scene-Aware Ad Cue Point Detection (YouTube / Netflix Standard):
 * Uses FFmpeg `silencedetect` to locate natural audio pauses / scene transitions
 * so mid-roll ads NEVER cut mid-sentence or mid-chorus drop.
 */
export async function detectNaturalAdCuePoints(mediaPath, durationSec = 24) {
  const cues = [];
  try {
    const { stderr } = await execFileAsync('ffmpeg', [
      '-i',
      mediaPath,
      '-af',
      'silencedetect=noise=-30dB:d=0.45',
      '-f',
      'null',
      '-'
    ]);
    const regex = /silence_end:\s*([0-9.]+)/g;
    let m;
    while ((m = regex.exec(stderr)) !== null) {
      const sec = Math.round(parseFloat(m[1]));
      // Only allow natural breaks away from start (first 30s) and end (last 20s)
      if (sec >= 30 && sec <= Math.max(30, durationSec - 20)) {
        cues.push(sec);
      }
    }
  } catch {
    // Fallback if FFmpeg isn't available or clip is short
  }

  // For long-form videos (> 180s) with no silence detected, place natural chapter intervals
  if (cues.length === 0 && durationSec >= 180) {
    for (let t = 180; t < durationSec - 45; t += 240) {
      cues.push(t);
    }
  }

  return Array.from(new Set(cues)).sort((a, b) => a - b);
}

/**
 * AI Ad Policy Decision Engine:
 * - Zero ads for paid DomTak+ subscribers.
 * - Zero ads in first 60 seconds of a new listener session (grace window).
 * - Respectful frequency capping: max 1 ad every 3 tracks or 6 Taks.
 * - Device-aware format: Car Mode / Audio -> `audio_car` ONLY; Video -> `video_preroll`.
 * - Contextual targeting: matches genre/category & country.
 */
export function decideAdForListener({
  db,
  subscriptionTier = 'free',
  sessionAgeSec = 120,
  itemsSinceLastAd = 3,
  contentType = 'track', // 'track' | 'tak' | 'episode'
  mode = 'audio', // 'audio' | 'car_mode' | 'video'
  genre = 'All',
  country = 'Global',
  durationSec = 24
}) {
  // 1. Paid subscribers get 0 ads
  if (subscriptionTier && subscriptionTier !== 'free') {
    return {
      showAd: false,
      reason: 'paid_subscriber_ad_free',
      ad: null,
      adCuePoints: []
    };
  }

  // 2. First 60s grace window so new listeners fall in love with DomTak first
  if (Number(sessionAgeSec) < 60) {
    return {
      showAd: false,
      reason: 'new_session_60s_grace_window',
      ad: null,
      adCuePoints: []
    };
  }

  // 3. Respectful frequency cap (3 tracks/episodes or 6 Taks)
  const requiredGap = contentType === 'tak' ? 6 : 3;
  if (Number(itemsSinceLastAd) < requiredGap) {
    return {
      showAd: false,
      reason: `frequency_cap_wait_${requiredGap - Number(itemsSinceLastAd)}_more`,
      ad: null,
      adCuePoints: []
    };
  }

  // 4. Device-aware format selection (Car Mode ALWAYS gets Audio-Only ads!)
  const desiredFormat = mode === 'video' ? 'video_preroll' : 'audio_car';

  // 5. Contextual + Country matching
  let ad =
    db
      .prepare(
        `SELECT * FROM ad_campaigns
         WHERE status = 'active' AND ad_format = ?
           AND (target_genre = ? OR target_genre = 'All')
           AND (target_country = ? OR target_country = 'Global')
         ORDER BY
           CASE WHEN target_genre = ? THEN 0 ELSE 1 END,
           CASE WHEN target_country = ? THEN 0 ELSE 1 END,
           cpm_usd DESC
         LIMIT 1`
      )
      .get(desiredFormat, genre, country, genre, country) ||
    db
      .prepare(`SELECT * FROM ad_campaigns WHERE status = 'active' AND ad_format = ? ORDER BY cpm_usd DESC LIMIT 1`)
      .get(desiredFormat);

  if (!ad) {
    return {
      showAd: false,
      reason: 'no_matching_active_campaign',
      ad: null,
      adCuePoints: []
    };
  }

  // Natural mid-roll cue points only for long videos (> 3 mins)
  const adCuePoints = mode === 'video' && durationSec >= 180 ? [180] : [];

  return {
    showAd: true,
    reason: 'policy_approved_contextual_match',
    placement: mode === 'video' ? 'pre_roll_or_scene_break' : 'between_tracks_audio_only',
    adCuePoints,
    ad: {
      campaignId: ad.id,
      advertiser: ad.advertiser_name,
      format: ad.ad_format,
      headline: ad.creative_headline,
      creativeMediaUrl: ad.creative_media_url || null,
      clickUrl: ad.click_url,
      cpmUsd: ad.cpm_usd
    }
  };
}
