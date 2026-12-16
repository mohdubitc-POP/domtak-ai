import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { MODAL_ENGINE_URL } from './modalBridge.js';
import { getDecryptedSecret } from './secretsSettings.js';
import { uploadToEdgeStorage } from './storage.js';

async function persistMediaToCloud(localFilePath, objectKey, fallbackUrl) {
  try {
    const cloudUrl = await uploadToEdgeStorage(localFilePath, objectKey);
    return cloudUrl || fallbackUrl;
  } catch (err) {
    console.warn('[LyriaStudio] Cloud media upload fallback to local:', err?.message);
    return fallbackUrl;
  }
}

const GCP_PROJECT = process.env.GCP_PROJECT_ID || 'ubitcbro-domtak';
const GCP_LOCATION = 'us-central1';

const SEED_LYRIA_STYLES = [
  {
    id: 'lyria-style-egyptian-tarab-classic',
    name: 'طرب مصري كلاسيكي — Classic Egyptian Tarab',
    genre: 'Egyptian Classic Tarab',
    mood: 'Deeply Soulful & Nostalgic',
    bpm: 82,
    vocal_profile: 'soulful_male',
    instruments: ['Oud', 'Qanun', 'Ney', 'Oriental Violin', 'Strings'],
    instrumental_only: 0,
    negative_prompt: 'EDM, trap, heavy bass, rock guitar, autotune, fast tempo',
    style_prompt: 'Authentic golden-era Egyptian Tarab orchestra with expressive Takht ensemble (Qanun, Oud, warm Ney, weeping Oriental violin section), classic Wahda and Maqsum percussion, lush dramatic orchestral swells, and deeply ornamented soulful Egyptian vocal phrasing.'
  },
  {
    id: 'lyria-style-egyptian-modern',
    name: 'بوب مصري عصري — Modern Egyptian Pop',
    genre: 'Egyptian Pop',
    mood: 'Emotional & Romantic',
    bpm: 96,
    vocal_profile: 'warm_female',
    instruments: ['Oud', 'Oriental Violin', 'Darbuka', 'Strings'],
    instrumental_only: 0,
    negative_prompt: 'heavy metal, harsh distortion, off-key vocals',
    style_prompt: 'Rich modern Cairo pop production with crisp Maqsum groove, warm acoustic Oud hooks, expressive Oriental violin counter-melodies, clean modern bassline, and glossy studio vocal mastering.'
  },
  {
    id: 'lyria-style-egyptian-shaabi',
    name: 'شعبي مصري راقي — Egyptian Shaabi & Urban',
    genre: 'Egyptian Shaabi',
    mood: 'Energetic & Street-Soul',
    bpm: 112,
    vocal_profile: 'soulful_male',
    instruments: ['Darbuka', 'Daf', 'Modern Synth', 'Deep Sub Bass'],
    instrumental_only: 0,
    negative_prompt: 'classical opera, slow ballad, ambient drone',
    style_prompt: 'Authentic modern Egyptian Shaabi groove driven by punchy tabla and darbuka rhythms, charismatic Cairo street accordion/oriental keyboard riffs, energetic call-and-response feel, and bold emotive Egyptian Shaabi vocal delivery.'
  },
  {
    id: 'lyria-style-egyptian-ballad',
    name: 'درامي مصري حزين — Egyptian Emotional Ballad',
    genre: 'Egyptian Drama Ballad',
    mood: 'Melancholic & Heartfelt',
    bpm: 74,
    vocal_profile: 'warm_female',
    instruments: ['Piano', 'Cello', 'Strings', 'Oud'],
    instrumental_only: 0,
    negative_prompt: 'upbeat dance, party drums, harsh synth, happy pop',
    style_prompt: 'Intimate cinematic Egyptian dramatic ballad opening with delicate solo piano and mournful cello, building into sweeping emotional Arabic strings and soft subtle percussion, spotlighting raw heartfelt vocal emotion.'
  },
  {
    id: 'lyria-style-khaliji-tarab',
    name: 'خليجي طربي أصيل — Classic Khaliji Tarab',
    genre: 'Khaliji Tarab',
    mood: 'Noble, Warm & Poetic',
    bpm: 88,
    vocal_profile: 'soulful_male',
    instruments: ['Oud', 'Qanun', 'Daf', 'Strings'],
    instrumental_only: 0,
    negative_prompt: 'EDM, trap, metal, Western rock',
    style_prompt: 'Authentic Gulf Khaliji Tarab arrangement with resonant Khaleeji Oud solo phrasing, traditional Samri and Adani Daf/Mirwas hand percussion, lush warm strings, and expressive poetic Khaliji vocal melismas.'
  },
  {
    id: 'lyria-style-levantine-dabke',
    name: 'دبكة شامية / أردنية — Levantine & Jordanian Dabke',
    genre: 'Levantine Dabke',
    mood: 'Festive & High Energy',
    bpm: 122,
    vocal_profile: 'soulful_male',
    instruments: ['Buzuq', 'Darbuka', 'Daf', 'Modern Synth'],
    instrumental_only: 0,
    negative_prompt: 'slow sad ballad, lo-fi, ambient',
    style_prompt: 'Electrifying Levantine and Jordanian Dabke celebration rhythm with driving Tabl and Darbuka stomp, crisp fast Buzuq and Mijwiz-inspired melodic leads, clapping percussion, and powerful charismatic vocals.'
  },
  {
    id: 'lyria-style-levantine-pop',
    name: 'شامي ولبناني حديث — Levantine Modern',
    genre: 'Levantine Pop',
    mood: 'Groovy & Uplifting',
    bpm: 104,
    vocal_profile: 'warm_female',
    instruments: ['Buzuq', 'Oud', 'Darbuka', 'Modern Synth'],
    instrumental_only: 0,
    negative_prompt: 'muddy mix, rock distortion',
    style_prompt: 'Contemporary Levantine Arabic pop blending crisp Buzuq and Oud melodies with modern danceable Darbuka percussion and warm radio-ready polish.'
  },
  {
    id: 'lyria-style-khaliji-night',
    name: 'خليجي ليلي فاخر — Luxury Khaliji Night',
    genre: 'Khaliji Modern',
    mood: 'Confident & Atmospheric',
    bpm: 102,
    vocal_profile: 'deep_male',
    instruments: ['Oud', 'Qanun', 'Daf', 'Deep Sub Bass'],
    instrumental_only: 0,
    negative_prompt: 'fast techno, chipmunk vocals',
    style_prompt: 'High-end contemporary Khaliji groove with authentic Khaleeji percussion, shimmering Qanun arpeggios, intimate Oud accents, and deep nocturnal R&B bass.'
  },
  {
    id: 'lyria-style-afro-oud-sax',
    name: 'أفرو-عربي عود وساكسفون — Afro-Arab Oud & Sax',
    genre: 'Afro-Arab Fusion',
    mood: 'Groovy & Uplifting',
    bpm: 108,
    vocal_profile: 'soulful_male',
    instruments: ['Oud', 'Saxophone', 'Electric Guitar', 'Daf'],
    instrumental_only: 0,
    negative_prompt: 'muddy mix, harsh screeching, EDM drops',
    style_prompt: 'Vibrant North African Tuareg and Afro-Arab fusion groove blending honey-wood Arabic Oud riffs, smooth golden jazz saxophone solos, warm percussion, and rich analog studio clarity.'
  },
  {
    id: 'lyria-style-maghrebi-rai',
    name: 'مغاربي / راي عصري — Modern Maghrebi Rai',
    genre: 'Maghrebi / Rai',
    mood: 'Energetic & Club',
    bpm: 112,
    vocal_profile: 'soulful_male',
    instruments: ['Modern Synth', 'Darbuka', 'Electric Guitar', 'Deep Sub Bass'],
    instrumental_only: 0,
    negative_prompt: 'slow ballad, classical choir',
    style_prompt: 'Catchy modern Maghrebi Rai pop with bright analog synth leads, driving North African percussion, expressive emotive vocals, and punchy modern bass.'
  },
  {
    id: 'lyria-style-arabic-trap',
    name: 'راب وتراب عربي — Arabic Trap & Hip-Hop',
    genre: 'Arabic Hip-Hop / Trap',
    mood: 'Confident & Atmospheric',
    bpm: 132,
    vocal_profile: 'deep_male',
    instruments: ['Oud', 'Deep Sub Bass', 'Modern Synth'],
    instrumental_only: 0,
    negative_prompt: 'cheerful pop, acoustic folk',
    style_prompt: 'Hard-hitting modern Arabic Trap beat combining dark atmospheric plucked Oud loops with crisp hi-hats, heavy 808 sub-bass, and bold studio presence.'
  },
  {
    id: 'lyria-style-arabic-deep-house',
    name: 'ديب هاوس شرقي — Oriental Deep House (DJ)',
    genre: 'Electronic / House',
    mood: 'Energetic & Club',
    bpm: 122,
    vocal_profile: 'warm_female',
    instruments: ['Oud', 'Ney', 'Modern Synth', 'Deep Sub Bass'],
    instrumental_only: 0,
    negative_prompt: 'heavy rock, off-beat drums',
    style_prompt: 'Hypnotic Oriental Deep House DJ groove with warm four-on-the-floor kick, airy Ney flute hooks, plucked Oud arpeggios, and atmospheric club mastering.'
  },
  {
    id: 'lyria-style-cinema-score',
    name: 'موسيقى تصويرية درامية — Cinematic Drama Score',
    genre: 'Cinematic Orchestral',
    mood: 'Dramatic & Suspenseful',
    bpm: 84,
    vocal_profile: 'none',
    instruments: ['Strings', 'Piano', 'Ney', 'Cello'],
    instrumental_only: 1,
    negative_prompt: 'vocals, singing, pop drums, upbeat jingle',
    style_prompt: 'Hollywood-grade Middle Eastern cinematic orchestral score with haunting Ney flute, solo cello, delicate piano motifs, and sweeping emotional string swells.'
  },
  {
    id: 'lyria-style-action-thriller',
    name: 'موسيقى تصويرية أكشن وإثارة — Thriller Soundtrack',
    genre: 'Cinematic Orchestral',
    mood: 'Dramatic & Suspenseful',
    bpm: 118,
    vocal_profile: 'none',
    instruments: ['Strings', 'Cello', 'Deep Sub Bass', 'Darbuka'],
    instrumental_only: 1,
    negative_prompt: 'vocals, singing, happy pop',
    style_prompt: 'Tense cinematic crime-thriller underscore with pulsing low strings, deep braams, rhythmic percussion ostinatos, and suspenseful atmospheric tension.'
  },
  {
    id: 'lyria-style-lofi-chill',
    name: 'لوفاي شرقي للسيارة — Oriental Lo-Fi Chill',
    genre: 'Lo-Fi / Chill',
    mood: 'Calm & Dreamy',
    bpm: 78,
    vocal_profile: 'none',
    instruments: ['Piano', 'Oud', 'Deep Sub Bass'],
    instrumental_only: 1,
    negative_prompt: 'vocals, aggressive drums, loud brass',
    style_prompt: 'Relaxing late-night Oriental Lo-Fi chill beat with gentle electric piano chords, soft plucked Oud melodies, warm analog tape texture, and mellow groove.'
  }
];

function ensureDefaultLyriaStyles() {
  const now = new Date().toISOString();
  const ins = db.prepare(`
    INSERT OR IGNORE INTO lyria_style_presets (
      id, artist_id, name, genre, mood, bpm, vocal_profile, instruments_json,
      instrumental_only, negative_prompt, style_prompt, is_default, created_at
    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const s of SEED_LYRIA_STYLES) {
    ins.run(
      s.id,
      s.name,
      s.genre,
      s.mood,
      s.bpm,
      s.vocal_profile,
      JSON.stringify(s.instruments),
      s.instrumental_only,
      s.negative_prompt,
      s.style_prompt,
      now
    );
  }
}

function mapStyleRow(r) {
  let instruments = [];
  try {
    instruments = JSON.parse(r.instruments_json || '[]');
  } catch {}
  return {
    id: r.id,
    artistId: r.artist_id,
    name: r.name,
    genre: r.genre,
    mood: r.mood,
    bpm: r.bpm,
    vocalProfile: r.vocal_profile,
    instruments,
    instrumentalOnly: Boolean(r.instrumental_only),
    negativePrompt: r.negative_prompt || '',
    stylePrompt: r.style_prompt || '',
    isDefault: Boolean(r.is_default),
    createdAt: r.created_at
  };
}

export function listLyriaStyles(artistId = '') {
  ensureDefaultLyriaStyles();
  const rows = artistId
    ? db
        .prepare(
          'SELECT * FROM lyria_style_presets WHERE artist_id IS NULL OR artist_id = ? ORDER BY is_default ASC, created_at DESC'
        )
        .all(String(artistId))
    : db.prepare('SELECT * FROM lyria_style_presets ORDER BY is_default ASC, created_at DESC').all();
  return rows.map(mapStyleRow);
}

export function saveLyriaStylePreset({
  artistId = null,
  name,
  genre = 'Arabic Pop',
  mood = 'Emotional & Cinematic',
  bpm = 100,
  vocalProfile = 'warm_female',
  instruments = [],
  instrumentalOnly = false,
  negativePrompt = '',
  stylePrompt = ''
}) {
  if (!String(name || '').trim()) {
    throw new Error('Style preset name is required.');
  }
  const id = `lstyle-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO lyria_style_presets (
      id, artist_id, name, genre, mood, bpm, vocal_profile, instruments_json,
      instrumental_only, negative_prompt, style_prompt, is_default, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    artistId ? String(artistId) : null,
    String(name).trim(),
    String(genre || 'Arabic Pop').trim(),
    String(mood || 'Emotional').trim(),
    Math.max(55, Math.min(180, Number(bpm) || 100)),
    String(vocalProfile || 'warm_female'),
    JSON.stringify(Array.isArray(instruments) ? instruments : []),
    instrumentalOnly ? 1 : 0,
    String(negativePrompt || '').trim(),
    String(stylePrompt || '').trim(),
    now
  );
  const row = db.prepare('SELECT * FROM lyria_style_presets WHERE id = ?').get(id);
  return mapStyleRow(row);
}

export function updateLyriaStylePreset(
  id,
  {
    name,
    genre,
    mood,
    bpm,
    vocalProfile,
    instruments,
    instrumentalOnly,
    negativePrompt,
    stylePrompt
  } = {}
) {
  const row = db.prepare('SELECT * FROM lyria_style_presets WHERE id = ?').get(String(id));
  if (!row) return null;
  db.prepare(`
    UPDATE lyria_style_presets
    SET name = ?, genre = ?, mood = ?, bpm = ?, vocal_profile = ?,
        instruments_json = ?, instrumental_only = ?, negative_prompt = ?, style_prompt = ?
    WHERE id = ?
  `).run(
    name !== undefined && String(name).trim() ? String(name).trim() : row.name,
    genre !== undefined ? String(genre).trim() : row.genre,
    mood !== undefined ? String(mood).trim() : row.mood,
    bpm !== undefined ? Math.max(55, Math.min(180, Number(bpm) || 100)) : row.bpm,
    vocalProfile !== undefined ? String(vocalProfile) : row.vocal_profile,
    Array.isArray(instruments) ? JSON.stringify(instruments) : row.instruments_json,
    instrumentalOnly !== undefined ? (instrumentalOnly ? 1 : 0) : row.instrumental_only,
    negativePrompt !== undefined ? String(negativePrompt).trim() : row.negative_prompt,
    stylePrompt !== undefined ? String(stylePrompt).trim() : row.style_prompt,
    row.id
  );
  const updated = db.prepare('SELECT * FROM lyria_style_presets WHERE id = ?').get(row.id);
  return mapStyleRow(updated);
}

export function deleteLyriaStylePreset(id) {
  db.prepare('DELETE FROM lyria_style_presets WHERE id = ? AND is_default = 0').run(String(id));
  return { ok: true };
}

export function listLyriaGenerations(artistId = '') {
  const rows = artistId
    ? db
        .prepare('SELECT * FROM lyria_song_generations WHERE artist_id = ? ORDER BY pinned DESC, created_at DESC LIMIT 50')
        .all(String(artistId))
    : db.prepare('SELECT * FROM lyria_song_generations ORDER BY pinned DESC, created_at DESC LIMIT 50').all();
  return rows.map((r) => ({
    id: r.id,
    artistId: r.artist_id,
    artistName: r.artist_name,
    title: r.title,
    modelId: r.model_id,
    stylePresetId: r.style_preset_id,
    promptCompiled: r.prompt_compiled,
    lyrics: r.lyrics,
    negativePrompt: r.negative_prompt,
    instrumentalOnly: Boolean(r.instrumental_only),
    durationSec: r.duration_sec,
    audioUrl: r.audio_url,
    coverUrl: r.cover_url || null,
    status: r.status,
    vaultState: r.vault_state || 'draft',
    pinned: Boolean(r.pinned),
    expiresAt: r.expires_at || null,
    errorMessage: r.error_message,
    createdAt: r.created_at
  }));
}

export function updateLyriaGeneration(id, { pinned, vaultState, title } = {}) {
  const row = db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(id));
  if (!row) throw new Error('Generated song not found');

  const nextPinned = pinned !== undefined ? (pinned ? 1 : 0) : (row.pinned ? 1 : 0);
  const validStates = ['draft', 'approved', 'published'];
  const nextState =
    vaultState !== undefined && validStates.includes(String(vaultState))
      ? String(vaultState)
      : row.vault_state || 'draft';
  const nextTitle = title !== undefined && String(title).trim() ? String(title).trim() : row.title;

  // Approved, published, or pinned tracks are kept permanently (no 30-day draft expiration)
  const nextExpiresAt =
    nextPinned === 1 || nextState === 'approved' || nextState === 'published'
      ? null
      : row.expires_at || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `UPDATE lyria_song_generations
     SET pinned = ?, vault_state = ?, title = ?, expires_at = ?
     WHERE id = ?`
  ).run(nextPinned, nextState, nextTitle, nextExpiresAt, String(id));

  const updated = db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(id));
  return {
    id: updated.id,
    artistId: updated.artist_id,
    artistName: updated.artist_name,
    title: updated.title,
    audioUrl: updated.audio_url,
    coverUrl: updated.cover_url || null,
    lyrics: updated.lyrics,
    status: updated.status,
    vaultState: updated.vault_state || 'draft',
    pinned: Boolean(updated.pinned),
    expiresAt: updated.expires_at || null,
    createdAt: updated.created_at
  };
}

export function deleteLyriaGeneration(id, uploadsRoot = '') {
  const row = db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(id));
  if (row?.audio_url && uploadsRoot && row.audio_url.startsWith('/uploads/audio/')) {
    const filePath = path.join(uploadsRoot, 'audio', path.basename(row.audio_url));
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignore fs cleanup error
    }
  }
  if (row?.cover_url && uploadsRoot && row.cover_url.startsWith('/uploads/images/')) {
    const coverPath = path.join(uploadsRoot, 'images', path.basename(row.cover_url));
    try {
      if (fs.existsSync(coverPath)) fs.unlinkSync(coverPath);
    } catch {
      // ignore fs cleanup error
    }
  }
  db.prepare('DELETE FROM lyria_song_generations WHERE id = ?').run(String(id));
  return { ok: true, deletedId: String(id) };
}

async function getVertexToken() {
  if (process.env.VERTEX_ACCESS_TOKEN) return process.env.VERTEX_ACCESS_TOKEN;
  try {
    const metaRes = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(1500) }
    );
    if (metaRes.ok) {
      const data = await metaRes.json();
      if (data?.access_token) return data.access_token;
    }
  } catch {
    // Local environment — fall back to gcloud CLI
  }
  return execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
}

async function buildSmartCoverPrompt({
  title,
  genre,
  mood,
  instruments = [],
  lyrics = '',
  stylePrompt = '',
  customCoverBrief = ''
}) {
  // Smart Creative Art Director (text-only ~0.8s, ~$0.0002) -> designs a unique visual concept
  // matching the exact lyrics, humor/emotion, genre, instruments & chosen art medium (illustration, pop-art, oil painting, 3D, or photography)
  // while strictly forbidding text/letters and real human faces!
  try {
    const token = await getVertexToken();
    const artDirectorInstruction = [
      'You are an award-winning conceptual Music Album Cover Art Director (like ECM Records, Warp, and modern editorial fine art).',
      'Given the song title, genre, mood, and lyrics (Arabic or English), invent ONE striking, poetic, museum-grade 1:1 square album cover visual concept in English for FLUX.',
      'Strict Creative Rules:',
      '1. Focus 100% on the STORY, EMOTION, PLACE, and METAPHORS of the lyrics (e.g., moonlit ocean tide at midnight, misty desert horizon at blue hour, rain-streaked glass with warm city bokeh, floating silk in golden light, dramatic minimalist surreal sculpture, bold pop-art object, nostalgic empty balcony at dawn).',
      '2. NEVER draw musical instruments (no guitars, no lutes, no drums, no microphones) unless the user explicitly requested a specific instrument in a custom visual brief.',
      '3. Vary the artistic medium creatively to fit the song (painterly oil canvas, analog 35mm fine-art photography, bold geometric graphic illustration, surrealist 3D minimalism, or moody architectural cinema).',
      '4. STRICTLY FORBIDDEN: NO text, NO letters, NO Arabic script, NO words, NO typography, NO logos, NO watermarks, and NO photorealistic human faces.',
      'Return ONLY the final English image prompt (60-90 words), plain text, no quotes or markdown.'
    ].join('\n');

    const cleanCustom = String(customCoverBrief || '').trim();
    const songContext = cleanCustom
      ? [
          `CREATOR'S EXPLICIT COVER VISION (FOLLOW THIS CLOSELY — translate/expand into vivid English FLUX art, strictly NO text/letters): ${cleanCustom}`,
          `Song Title: ${title || 'Untitled'}`
        ].join('\n')
      : [
          `Song Title: ${title || 'Untitled'}`,
          `Genre: ${genre || 'Arabic Music'}`,
          `Emotional Mood: ${mood || 'Atmospheric'}`,
          lyrics ? `Song Lyrics (draw your visual metaphor from these words):\n${String(lyrics).slice(0, 750)}` : '',
          !lyrics && stylePrompt ? `Visual Vibe: ${stylePrompt.slice(0, 180)}` : ''
        ]
          .filter(Boolean)
          .join('\n');

    const geminiModel = process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash';
    const gRes = await fetch(
      `https://aiplatform.googleapis.com/v1/projects/${GCP_PROJECT}/locations/global/publishers/google/models/${geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${artDirectorInstruction}\n\n${songContext}` }] }],
          generationConfig: {
            temperature: 0.8,
            maxOutputTokens: 260,
            thinkingConfig: { thinkingBudget: 0 }
          }
        }),
        signal: AbortSignal.timeout(20000)
      }
    );
    if (gRes.ok) {
      const gData = await gRes.json().catch(() => ({}));
      const crafted = String(gData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim().replace(/^["']|["']$/g, '');
      if (crafted.length > 30) {
        console.log('[CoverArtPrompt]', crafted);
        return `${crafted} Strictly no text, no letters, no Arabic script, no typography, no watermarks, no photorealistic human faces.`;
      }
    } else {
      console.warn('[LyriaStudio] Cover art director HTTP:', gRes.status);
    }
  } catch (err) {
    console.warn('[LyriaStudio] Smart cover art director fallback:', err?.message);
  }

  // Dynamic fallback derived from custom vision or mood/genre (ZERO quotes & ZERO "album cover" so FLUX never renders garbled text!)
  const rawHint = String(customCoverBrief || mood || genre || 'atmospheric midnight desert horizon').replace(/["'«»“”]/g, '').slice(0, 120);
  return `Pure textless fine-art cinematic painting inspired by ${rawHint}, rich volumetric lighting, evocative atmospheric scenery, bold painterly color palette, gallery-grade square composition, completely blank of any letters, words, logos, or typography, no human faces.`;
}

async function generateAutoCoverArt({
  id,
  title,
  genre,
  mood,
  instruments = [],
  lyrics = '',
  stylePrompt = '',
  customCoverBrief = '',
  uploadsRoot
}) {
  try {
    const visualBrief = await buildSmartCoverPrompt({
      title,
      genre,
      mood,
      instruments,
      lyrics,
      stylePrompt,
      customCoverBrief
    });

    // 1. Primary (while FAL_API_KEY has credits): fal.ai FLUX Schnell (~2.1s, $0.003, zero cold start)
    const falKey = String(process.env.FAL_API_KEY || getDecryptedSecret('FAL_API_KEY') || '').trim();
    if (falKey) {
      try {
        const falRes = await fetch('https://fal.run/fal-ai/flux/schnell', {
          method: 'POST',
          headers: {
            Authorization: `Key ${falKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            prompt: visualBrief,
            image_size: 'square_hd',
            num_inference_steps: 4,
            num_images: 1
          }),
          signal: AbortSignal.timeout(20000)
        });
        const falData = await falRes.json().catch(() => ({}));
        const falImgUrl = falData?.images?.[0]?.url || '';
        if (falRes.ok && falImgUrl) {
          const dl = await fetch(falImgUrl);
          if (dl.ok) {
            const imagesDir = path.join(uploadsRoot, 'images');
            fs.mkdirSync(imagesDir, { recursive: true });
            const filename = `cover-${id}.jpg`;
            const localCoverPath = path.join(imagesDir, filename);
            fs.writeFileSync(localCoverPath, Buffer.from(await dl.arrayBuffer()));
            return await persistMediaToCloud(localCoverPath, `uploads/images/${filename}`, `/uploads/images/${filename}`);
          }
        }
      } catch (falErr) {
        console.warn('[LyriaStudio] fal.ai cover fallback to Modal FLUX:', falErr?.message);
      }
    }

    // 2. Automatic Fallback: Our own Modal FLUX.1-dev engine (never fails if fal.ai credits run out!)
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.MODAL_ENGINE_API_KEY) {
      headers['x-domtak-key'] = process.env.MODAL_ENGINE_API_KEY;
    }
    const submitRes = await fetch(`${MODAL_ENGINE_URL}/image`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: visualBrief,
        width: 1024,
        height: 1024,
        jobId: `cover-${id}`
      })
    });
    const submit = await submitRes.json().catch(() => ({}));
    if (!submitRes.ok || !submit?.modalCallId) return null;

    let outputPath = null;
    for (let i = 0; i < 45; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      const stRes = await fetch(`${MODAL_ENGINE_URL}/jobs/${encodeURIComponent(submit.modalCallId)}`, { headers });
      const st = await stRes.json().catch(() => ({}));
      if (st?.status === 'completed' && st?.result?.outputPath) {
        outputPath = st.result.outputPath;
        break;
      }
      if (st?.status === 'failed') return null;
    }
    if (!outputPath) return null;

    const rel = String(outputPath).replace(/^\/domtak_out\//, '');
    const resp = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`, { headers });
    if (!resp.ok) return null;

    const imagesDir = path.join(uploadsRoot, 'images');
    fs.mkdirSync(imagesDir, { recursive: true });
    const filename = `cover-${id}.png`;
    const localCoverPath = path.join(imagesDir, filename);
    fs.writeFileSync(localCoverPath, Buffer.from(await resp.arrayBuffer()));
    return await persistMediaToCloud(localCoverPath, `uploads/images/${filename}`, `/uploads/images/${filename}`);
  } catch (err) {
    console.warn('[LyriaStudio] Modal FLUX parallel cover art skipped:', err?.message);
    return null;
  }
}

/**
 * Compiles a Lyria 3 Pro / Lyria 3 Clip prompt following Google Gemini Lyria 3 global structure
 * (Genre + Mood + Tempo/BPM + Vocal Profile + Instruments + Style Direction + Optional Structured Lyrics).
 */
/**
 * Sanitizes Arabic instrumental stage directions written inside parentheses `(...)`
 * so Lyria 3 NEVER sings "(عزف منفرد...)" or "(موسيقى...)" out loud as lyrics!
 */
function sanitizeLyriaLyrics(rawLyrics = '') {
  const lines = String(rawLyrics || '').split('\n');
  const stageCueRegex = /^\s*\([^)]*(?:عزف|صولو|موسيق|إيقاع|ايقاع|خاتمة|مقدمة|فاصل|ساكس|عود|ناي|كمان|جيتار|بيانو|دربكة|يتلاشى|منفرد)[^)]*\)\s*$/;
  const arSectionMap = [
    [/^\s*\[?\s*(?:خاتمة\s+موسيقية|أوترو|اوترو)[^\]]*\]?\s*$/i, '[Instrumental Outro: expressive instruments fading out gently, no vocals]'],
    [/^\s*\[?\s*(?:مقدمة\s+موسيقية|إنترو|انترو)[^\]]*\]?\s*$/i, '[Instrumental Intro: no vocals]'],
    [/^\s*\[?\s*(?:فاصل\s+موسيقي|موسيقى)[^\]]*\]?\s*$/i, '[Instrumental Interlude: no vocals]']
  ];
  return lines
    .map((line) => {
      if (stageCueRegex.test(line)) {
        return '[Instrumental Solo: expressive melody fading smoothly, no vocals]';
      }
      for (const [rx, rep] of arSectionMap) {
        if (rx.test(line)) return rep;
      }
      return line;
    })
    .join('\n')
    .trim();
}

export function compileLyria3Prompt({
  genre,
  mood,
  bpm,
  vocalProfile,
  vocalSignaturePrompt = '',
  instruments = [],
  instrumentalOnly = false,
  stylePrompt = '',
  lyrics = '',
  freePromptMode = false
}) {
  const safeLyrics = sanitizeLyriaLyrics(lyrics);
  if (freePromptMode && String(stylePrompt || '').trim()) {
    const pure = String(stylePrompt).trim();
    return !instrumentalOnly && safeLyrics
      ? `${pure}\n\nLyrics:\n${safeLyrics}`
      : pure;
  }
  const vocalMap = {
    warm_female: 'expressive warm female lead vocal',
    soulful_male: 'soulful emotive male lead vocal',
    deep_male: 'deep resonant male baritone vocal',
    duet: 'harmonized male and female vocal duet',
    choir: 'cinematic layered backing choir',
    none: 'purely instrumental, no vocals'
  };
  const cleanVocalSig = String(vocalSignaturePrompt || '').trim();
  const vocalLine = instrumentalOnly
    ? 'Arrangement: Pure instrumental track with NO vocals.'
    : `Vocals: ${vocalMap[vocalProfile] || vocalMap.warm_female}.${
        cleanVocalSig ? ` Consistent Artist Vocal Signature: ${cleanVocalSig}.` : ''
      }`;
  const parts = [
    `Genre: ${genre || 'Arabic Pop'}.`,
    `Mood: ${mood || 'Emotional & Cinematic'}.`,
    `Tempo: ${Number(bpm) || 100} BPM.`,
    instruments.length ? `Instruments: ${instruments.join(', ')}.` : '',
    vocalLine,
    stylePrompt ? `Production Style: ${stylePrompt.trim()}` : '',
    !instrumentalOnly && safeLyrics ? `\nLyrics:\n${safeLyrics}` : ''
  ].filter(Boolean);
  return parts.join(' ');
}

/**
 * Generates an original song via Vertex AI Lyria 3 (`lyria-3-pro-preview` or `lyria-3-clip-preview`).
 * Only invoked when the creator explicitly clicks "Generate Song" in the UI.
 */
export async function generateLyria3Song({
  artistId,
  artistName,
  title,
  modelId = 'lyria-3-pro-preview',
  stylePresetId = null,
  genre = 'Arabic Pop',
  mood = 'Emotional & Cinematic',
  bpm = 100,
  vocalProfile = 'warm_female',
  vocalSignaturePrompt = '',
  instruments = [],
  instrumentalOnly = false,
  stylePrompt = '',
  lyrics = '',
  negativePrompt = '',
  freePromptMode = false,
  coverPrompt = '',
  uploadsRoot
}) {
  const cleanModel = ['lyria-3-pro-preview', 'lyria-3-clip-preview', 'lyria-002'].includes(modelId)
    ? modelId
    : 'lyria-3-pro-preview';
  // Auto-load saved Artist Vocal Signature from DB if not explicitly passed
  let resolvedVocalSig = String(vocalSignaturePrompt || '').trim();
  if (!resolvedVocalSig && artistId) {
    const aRow = db.prepare('SELECT vocal_signature_prompt FROM artists WHERE id = ?').get(String(artistId));
    if (aRow?.vocal_signature_prompt) resolvedVocalSig = String(aRow.vocal_signature_prompt).trim();
  }
  const promptCompiled = compileLyria3Prompt({
    genre,
    mood,
    bpm,
    vocalProfile,
    vocalSignaturePrompt: resolvedVocalSig,
    instruments,
    instrumentalOnly,
    stylePrompt,
    lyrics,
    freePromptMode
  });

  const id = `lyria-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const durationSec = cleanModel === 'lyria-3-clip-preview' ? 30 : 120;

  db.prepare(`
    INSERT INTO lyria_song_generations (
      id, artist_id, artist_name, title, model_id, style_preset_id, prompt_compiled,
      lyrics, negative_prompt, instrumental_only, duration_sec, audio_url, status, vault_state, pinned, expires_at, error_message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'generating', 'draft', 0, ?, NULL, ?)
  `).run(
    id,
    String(artistId),
    String(artistName || 'DomTak Artist'),
    String(title || 'Untitled Lyria Song').trim(),
    cleanModel,
    stylePresetId || null,
    promptCompiled,
    String(lyrics || '').trim(),
    String(negativePrompt || '').trim(),
    instrumentalOnly ? 1 : 0,
    durationSec,
    expiresAt,
    now
  );

  try {
    const token = await getVertexToken();

    // Run Lyria 3 song generation AND bespoke album cover art generation IN PARALLEL (zero extra wait!)
    const songPromise = (async () => {
      if (cleanModel.startsWith('lyria-3')) {
        const url = `https://aiplatform.googleapis.com/v1beta1/projects/${GCP_PROJECT}/locations/global/interactions`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: cleanModel,
            input: promptCompiled
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error?.message || `Vertex Lyria 3 HTTP ${res.status}`);
        }
        const outputs = Array.isArray(data?.outputs) ? data.outputs : [];
        const audioOut = outputs.find((o) => o?.type === 'audio' && o?.data);
        if (!audioOut?.data) {
          throw new Error('Lyria 3 returned no audio bytes');
        }
        return {
          b64: audioOut.data,
          mimeType: String(audioOut.mime_type || audioOut.mimeType || 'audio/mp3')
        };
      }

      // Legacy fallback for lyria-002 only if explicitly requested
      const url = `https://${GCP_LOCATION}-aiplatform.googleapis.com/v1/projects/${GCP_PROJECT}/locations/${GCP_LOCATION}/publishers/google/models/${cleanModel}:predict`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          instances: [
            {
              prompt: promptCompiled,
              ...(negativePrompt ? { negative_prompt: String(negativePrompt).trim() } : {})
            }
          ],
          parameters: { sample_count: 1 }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error?.message || `Vertex Lyria HTTP ${res.status}`);
      }
      const pred = data?.predictions?.[0] || {};
      const b64 = pred.bytesBase64Encoded || pred.audioContent || pred.audio?.bytesBase64Encoded || '';
      if (!b64) {
        throw new Error('Lyria returned no audio bytes');
      }
      return { b64, mimeType: String(pred.mimeType || 'audio/wav') };
    })();

    const coverPromise = generateAutoCoverArt({
      id,
      title,
      genre,
      mood,
      instruments,
      lyrics,
      stylePrompt,
      customCoverBrief: String(coverPrompt || '').trim(),
      uploadsRoot
    });

    // Wait for the song first (~15-25s), then give the parallel cover up to 4s grace; never block the song for 90s!
    const songResult = await songPromise;
    const coverUrl = await Promise.race([
      coverPromise,
      new Promise((resolve) => setTimeout(() => resolve(null), 4000))
    ]);

    const audioDir = path.join(uploadsRoot, 'audio');
    fs.mkdirSync(audioDir, { recursive: true });
    const ext = songResult.mimeType.includes('mp3') || songResult.mimeType.includes('mpeg') ? 'mp3' : 'wav';
    const filename = `${id}.${ext}`;
    const localAudioPath = path.join(audioDir, filename);
    fs.writeFileSync(localAudioPath, Buffer.from(songResult.b64, 'base64'));
    const audioUrl = await persistMediaToCloud(localAudioPath, `uploads/audio/${filename}`, `/uploads/audio/${filename}`);

    db.prepare(`UPDATE lyria_song_generations SET status = 'completed', audio_url = ?, cover_url = ? WHERE id = ?`).run(
      audioUrl,
      coverUrl,
      id
    );

    // If cover is still finishing on Modal GPU cold-start, update DB silently as soon as it lands
    if (!coverUrl) {
      coverPromise
        .then((lateCoverUrl) => {
          if (lateCoverUrl) {
            db.prepare(`UPDATE lyria_song_generations SET cover_url = ? WHERE id = ?`).run(lateCoverUrl, id);
          }
        })
        .catch(() => {});
    }
    return { ok: true, id, audioUrl, coverUrl, modelId: cleanModel, status: 'completed' };
  } catch (err) {
    const msg = err?.message || 'Lyria 3 generation failed';
    db.prepare(`UPDATE lyria_song_generations SET status = 'failed', error_message = ? WHERE id = ?`).run(msg, id);
    throw err;
  }
}

function mapGenerationRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    artistId: r.artist_id,
    artistName: r.artist_name,
    title: r.title,
    modelId: r.model_id,
    stylePresetId: r.style_preset_id,
    promptCompiled: r.prompt_compiled,
    lyrics: r.lyrics || '',
    negativePrompt: r.negative_prompt || '',
    instrumentalOnly: Boolean(r.instrumental_only),
    durationSec: r.duration_sec,
    audioUrl: r.audio_url || null,
    coverUrl: r.cover_url || null,
    status: r.status,
    vaultState: r.vault_state || 'draft',
    pinned: Boolean(r.pinned),
    expiresAt: r.expires_at || null,
    errorMessage: r.error_message || null,
    createdAt: r.created_at
  };
}

export function deleteLyriaGenerationCover(id, uploadsRoot) {
  const row = db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(id));
  if (!row) throw new Error('Generated song not found');
  if (row.cover_url && uploadsRoot) {
    const rel = String(row.cover_url).replace(/^\/uploads\//, '');
    const full = path.join(uploadsRoot, rel);
    if (fs.existsSync(full)) {
      try { fs.unlinkSync(full); } catch {}
    }
  }
  db.prepare('UPDATE lyria_song_generations SET cover_url = NULL WHERE id = ?').run(String(id));
  return mapGenerationRow(db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(id)));
}

export async function regenerateLyriaGenerationCover(id, { customPrompt = '', uploadsRoot } = {}) {
  const row = db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(id));
  if (!row) throw new Error('Generated song not found');
  // Remove old cover file cleanly if present
  if (row.cover_url && uploadsRoot) {
    const rel = String(row.cover_url).replace(/^\/uploads\//, '');
    const full = path.join(uploadsRoot, rel);
    if (fs.existsSync(full)) {
      try { fs.unlinkSync(full); } catch {}
    }
  }
  const freshId = `${row.id}-${Date.now().toString(36).slice(-4)}`;
  const newCoverUrl = await generateAutoCoverArt({
    id: freshId,
    title: row.title || '',
    genre: '',
    mood: '',
    instruments: [],
    lyrics: row.lyrics || '',
    stylePrompt: row.prompt_compiled || '',
    customCoverBrief: String(customPrompt || '').trim(),
    uploadsRoot
  });
  if (!newCoverUrl) throw new Error('تعذّر توليد غلاف جديد حالياً، جرّب مرة أخرى.');
  db.prepare('UPDATE lyria_song_generations SET cover_url = ? WHERE id = ?').run(newCoverUrl, String(id));
  return mapGenerationRow(db.prepare('SELECT * FROM lyria_song_generations WHERE id = ?').get(String(id)));
}
