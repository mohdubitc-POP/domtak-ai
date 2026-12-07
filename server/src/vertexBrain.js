import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GCP_PROJECT = process.env.GCP_PROJECT_ID || 'ubitcbro-domtak';
const GCP_LOCATION = process.env.VERTEX_LOCATION || 'us-central1';
const GEMINI_LOCATION = process.env.VERTEX_GEMINI_LOCATION || 'global';
const GEMINI_FLASH_MODEL = process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash';
const GEMINI_DIRECTOR_FAST_MODEL = process.env.VERTEX_GEMINI_DIRECTOR_FAST_MODEL || 'gemini-4-hydrogen';
const GEMINI_PRO_MODEL = process.env.VERTEX_GEMINI_PRO_MODEL || 'gemini-4-neon';
const GEMINI_PRO_FALLBACK_MODEL = process.env.VERTEX_GEMINI_PRO_FALLBACK_MODEL || 'gemini-4-argon';
const LYRIA_MODEL = process.env.VERTEX_LYRIA_MODEL || 'lyria-002';

// Load our permanent 10-rule Director Brain specification
const BRAIN_RULES_PATH = path.resolve(__dirname, '../../docs/AUTO_STAGE_DIRECTOR_BRAIN.md');
const DIRECTOR_BRAIN_RULES = fs.existsSync(BRAIN_RULES_PATH)
  ? fs.readFileSync(BRAIN_RULES_PATH, 'utf-8')
  : 'Follow DomTak Auto-Stage AI Director Brain v2.0 rules: positive-only Flux prompts, calm first frames, 1024x576 minimum HD, no crowd behind performers, audio-synced instruments, 8-10s unbroken takes.';

let cachedToken = null;
let cachedTokenExpiry = 0;

/**
 * Obtains a GCP OAuth2 access token for Vertex AI:
 * 1) On Cloud Run: uses GCE Metadata Server (zero keys, instant ADC).
 * 2) Locally: uses `google-auth-library` or `gcloud auth print-access-token`.
 */
async function getVertexAccessToken() {
  if (cachedToken && Date.now() < cachedTokenExpiry - 60_000) {
    return cachedToken;
  }

  // 1) Cloud Run / GCE Metadata Server
  if (process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT) {
    try {
      const res = await fetch(
        'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
        { headers: { 'Metadata-Flavor': 'Google' } }
      );
      if (res.ok) {
        const data = await res.json();
        cachedToken = data.access_token;
        cachedTokenExpiry = Date.now() + (data.expires_in || 3000) * 1000;
        return cachedToken;
      }
    } catch {
      // Fallback to local auth
    }
  }

  // 2) Explicit token or local gcloud CLI (for local dev with ubitcbro@gmail.com)
  if (process.env.VERTEX_ACCESS_TOKEN) {
    return process.env.VERTEX_ACCESS_TOKEN;
  }

  const account = process.env.GCP_LOCAL_ACCOUNT || 'ubitcbro@gmail.com';
  const token = execSync(`gcloud auth print-access-token --account=${account}`, {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
  cachedToken = token;
  cachedTokenExpiry = Date.now() + 45 * 60 * 1000;
  return token;
}

export function getBrainStatus() {
  return {
    provider: 'Google Cloud Vertex AI',
    project: GCP_PROJECT,
    location: GCP_LOCATION,
    geminiProModel: GEMINI_PRO_MODEL,
    geminiProFallbackModel: GEMINI_PRO_FALLBACK_MODEL,
    geminiFlashModel: GEMINI_FLASH_MODEL,
    musicModel: LYRIA_MODEL,
    rulesLoaded: fs.existsSync(BRAIN_RULES_PATH),
    routing: {
      deepDirecting: `${GEMINI_PRO_MODEL} (fallback: ${GEMINI_PRO_FALLBACK_MODEL})`,
      fastAndVoice: GEMINI_FLASH_MODEL,
      music: LYRIA_MODEL
    },
    capabilities: [
      'vertex_lyria_music_generation',
      'gemini_4_neon_deep_director',
      'gemini_3_8_flash_voice_audio_to_text',
      'gemini_reference_image_lock',
      'auto_3_creative_suggestions',
      'rule_enforced_flux_kontext_ltx25_storyboard'
    ]
  };
}

/**
 * Low-level Vertex AI Gemini call with smart model selection (Pro for deep directing, Flash for fast/voice tasks).
 */
async function callVertexGemini({
  model = GEMINI_FLASH_MODEL,
  systemInstruction,
  parts,
  responseMimeType = 'application/json',
  temperature = 0.7
}) {
  const token = await getVertexAccessToken();
  const host = GEMINI_LOCATION === 'global' ? 'aiplatform.googleapis.com' : `${GEMINI_LOCATION}-aiplatform.googleapis.com`;
  const modelsToTry = model === GEMINI_PRO_MODEL ? [GEMINI_PRO_MODEL, GEMINI_PRO_FALLBACK_MODEL] : [model];

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature,
      responseMimeType
    }
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }

  let lastErr = null;
  for (let i = 0; i < modelsToTry.length; i++) {
    const activeModel = modelsToTry[i];
    const url = `https://${host}/v1/projects/${GCP_PROJECT}/locations/${GEMINI_LOCATION}/publishers/google/models/${activeModel}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (responseMimeType === 'application/json') {
        const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        return JSON.parse(cleaned);
      }
      return text;
    }

    const errText = await res.text();
    lastErr = new Error(`Vertex Gemini (${activeModel}) error (${res.status}): ${errText.slice(0, 500)}`);
    if ((res.status === 429 || res.status >= 500) && i + 1 < modelsToTry.length) {
      continue;
    }
    throw lastErr;
  }
  throw lastErr;
}

/**
 * Step 1: Vertex AI Lyria (`lyria-002`) Music Generation.
 * If the user writes an Arabic or casual prompt, Gemini first enriches it into a studio-grade English Lyria prompt!
 */
export async function generateVertexMusic({ prompt, negativePrompt = '', seed, uploadsDir }) {
  const token = await getVertexAccessToken();

  // Translate/enrich casual Arabic/English idea into an optimal Lyria-002 music prompt
  let musicalPrompt = prompt;
  try {
    const enriched = await callVertexGemini({
      systemInstruction:
        'You are a world-class music producer. Convert the user request (Arabic or English) into a concise, vivid English instrumental music production prompt for Google Vertex AI Lyria-002 (specify genre, instruments, tempo/BPM, mood, arrangement). Return JSON: {"lyriaPrompt":"...","titleAr":"...","titleEn":"...","genre":"...","bpm":100}.',
      parts: [{ text: `User music request: ${prompt}` }],
      temperature: 0.6
    });
    if (enriched?.lyriaPrompt) {
      musicalPrompt = enriched.lyriaPrompt;
    }
  } catch {
    // Fallback to raw prompt if enrichment fails
  }

  const url = `https://${GCP_LOCATION}-aiplatform.googleapis.com/v1/projects/${GCP_PROJECT}/locations/${GCP_LOCATION}/publishers/google/models/${LYRIA_MODEL}:predict`;
  const instance = { prompt: musicalPrompt };
  if (negativePrompt) instance.negative_prompt = negativePrompt;
  if (seed !== undefined && seed !== null && seed !== '') instance.seed = Number(seed);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ instances: [instance], parameters: {} })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Vertex Lyria error (${res.status}): ${errText.slice(0, 500)}`);
  }

  const data = await res.json();
  const pred = data?.predictions?.[0];
  const b64 = pred?.bytesBase64Encoded || pred?.audioContent;
  if (!b64) {
    throw new Error('Vertex Lyria returned no audio bytes');
  }

  const fileName = `lyria-${uuidv4().slice(0, 8)}.wav`;
  const outPath = path.join(uploadsDir, fileName);
  fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));

  return {
    ok: true,
    model: LYRIA_MODEL,
    originalPrompt: prompt,
    lyriaPrompt: musicalPrompt,
    audioUrl: `/uploads/${fileName}`,
    fileName
  };
}

/**
 * Step 2: Audio-to-Text Voice Brief Transcription (Arabic + English) via Gemini 2.5 Flash.
 */
export async function transcribeVoiceBrief({ buffer, mimeType = 'audio/webm' }) {
  const b64 = buffer.toString('base64');
  return callVertexGemini({
    systemInstruction:
      'You are DomTak.ai Voice Director Assistant. Accurately transcribe the artist voice note (Arabic dialects, Levantine, Egyptian, Khaleeji, Fusha, or English) and extract their creative direction intent. Return strict JSON: {"transcript":"...","language":"ar|en","detectedFormat":"live_concert|music_video|ai_series|comedy_sketch|documentary|taks_9_16","requestedElements":["..."],"crowdTalkText":"optional if artist wants to speak to crowd"}',
    parts: [
      { inlineData: { mimeType, data: b64 } },
      { text: 'Transcribe this artist voice note accurately and extract their creative direction.' }
    ],
    temperature: 0.2
  });
}

/**
 * Step 3: Full Multimodal Director Brain (`Gemini 2.5 Flash` on Vertex AI).
 * - Listens directly to the song audio (extracts lyrics, dialect, mood, instruments, vocal sections).
 * - Listens to optional Artist Voice Brief (Audio-to-Text) OR reads typed text brief.
 * - Inspects optional Reference Image.
 * - If no custom direction is provided, generates 3 tailored creative concepts.
 * - Always outputs an executable Scene-by-Scene Director Plan strictly obeying `AUTO_STAGE_DIRECTOR_BRAIN.md`.
 */
export async function runDirectorBrain({
  songBuffer = null,
  songMime = 'audio/mpeg',
  voiceBuffer = null,
  voiceMime = 'audio/webm',
  refImageBuffer = null,
  refImageMime = 'image/jpeg',
  textBrief = '',
  artistName = 'DomTak Artist',
  projectTitle = '',
  seasonNumber = 1,
  episodeNumber = 1,
  charactersText = '',
  conversationHistory = [],
  format = 'live_concert',
  selectedConceptTitle = ''
}) {
  const parts = [];

  if (songBuffer) {
    parts.push({ inlineData: { mimeType: songMime, data: songBuffer.toString('base64') } });
  }
  if (voiceBuffer) {
    parts.push({ inlineData: { mimeType: voiceMime, data: voiceBuffer.toString('base64') } });
  }
  if (refImageBuffer) {
    parts.push({ inlineData: { mimeType: refImageMime, data: refImageBuffer.toString('base64') } });
  }

  const hasCustomDirection = Boolean(
    voiceBuffer || refImageBuffer || (textBrief && textBrief.trim()) || selectedConceptTitle || projectTitle
  );

  const isVertical = format === 'taks_9_16';
  const targetRes = isVertical ? '576x1024 (9:16 vertical Reels/Taks)' : '1024x576 (16:9 widescreen HD)';
  const historyBlock = Array.isArray(conversationHistory) && conversationHistory.length
    ? `Previous step-by-step conversation with creator:\n${conversationHistory
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'Creator' : 'Gemini Director'}: ${m.text}`)
        .join('\n')}`
    : '';

  const userPrompt = [
    `Target Format: ${format} (${targetRes})`,
    projectTitle ? `Project / Series / Video Title: ${projectTitle}` : '',
    format === 'ai_series' ? `Season ${seasonNumber}, Episode ${episodeNumber}` : '',
    charactersText ? `Main Characters: ${charactersText}` : '',
    artistName ? `Creator / Lead Talent: ${artistName}` : '',
    historyBlock,
    textBrief ? `Creator Latest Instruction: ${textBrief}` : '',
    selectedConceptTitle ? `Selected Concept: ${selectedConceptTitle}` : '',
    songBuffer ? 'An audio track is attached. Listen carefully to its lyrics, dialect, mood, instruments, and structure.' : '',
    voiceBuffer ? 'A creator voice note is attached. Transcribe it accurately and follow every instruction they spoke.' : '',
    refImageBuffer ? 'A visual reference image is attached. Match its character identity, wardrobe, lighting, and world.' : '',
    hasCustomDirection
      ? 'Walk step-by-step with the creator: respond warmly in their language (Arabic if they wrote/spoke Arabic), ask 1 smart next-step question in `directorReply`, update the Scene-by-Scene Storyboard (including dialogue/narration lines for series/sketches/docs or vocal sync for music), AND keep 3 concept options.'
      : 'The creator has not given custom instructions yet. Propose 3 tailored creative concepts (Arabic & English) for this format and build a starter Scene-by-Scene Storyboard for Concept #1.'
  ]
    .filter(Boolean)
    .join('\n');

  parts.push({ text: userPrompt });

  const systemInstruction = `You are the Universal Chief AI Film, Series, Reels & Music Director Brain for DomTak.ai (دُم تَك).
You direct ALL 6 formats equally well — NOT just live concerts:
- ai_series: Series with Seasons/Episodes, consistent characters (Kontext-locked), Shot/Reverse-Shot dialogue lines, locations, cliffhangers.
- music_video: Narrative/cinematic story music videos matched to song lyrics & emotional arc.
- live_concert: Live Arena/Stage concerts on DOMTAK stage with instrument-synced band & dialect-matched crowd talk.
- taks_9_16: High-retention 9:16 vertical Reels/Taks (576x1024) with instant 2s visual hook & punchy pacing.
- comedy_sketch: Funny character-driven sketches with sharp comedic dialogue & reaction beats.
- documentary: Cinematic documentaries with narrator voiceover chapters & evocative B-roll.

You MUST strictly obey every production rule below:
${DIRECTOR_BRAIN_RULES}

CRITICAL REMINDERS:
1. Positive-Only FLUX/Kontext prompts: NEVER use negative words ("no ...", "without ..."). Describe positively what IS in frame.
2. Calm Neutral First Frame: relaxed natural posture; let LTX 2.5 generate emotion & gestures.
3. Resolution: 576x1024 for taks_9_16, 1024x576 for all 16:9 formats.
4. For ai_series / comedy_sketch / documentary: set crowdTalkIntro.enabled = false and write actual character dialogue or narrator voiceover inside each scene's "dialogueOrLyrics" field!
5. Always include a friendly, sharp, concise "directorReply" in Arabic (or English if user used English) walking the creator step-by-step through the next scene or refinement!

Return STRICT JSON matching this exact schema:
{
  "directorReply": "رسالة المخرج التفاعلية خطوة بخطوة للعميل (مثلاً: جهّزتلك 5 مشاهد للحلقة الأولى من المسلسل، تحب نعدّل مشهد المقهى أو نضيف شخصية ثانية قبل التنفيذ؟)",
  "voiceTranscript": "Exact transcript of creator voice note if provided, else empty string",
  "songAnalysis": {
    "detectedLyricsExcerpt": "Key lyrics or story theme",
    "dialect": "ar_fusha | ar_egyptian | ar_khaleeji | ar_levantine | en",
    "mood": "Mood summary",
    "detectedInstruments": [],
    "estimatedBpm": 0
  },
  "suggestions": [
    {
      "id": "concept_1",
      "titleAr": "عنوان الفكرة بالعربي",
      "titleEn": "Concept Title",
      "pitchAr": "وصف قصير وجذاب للفكرة",
      "pitchEn": "Short compelling pitch",
      "stageOrLocation": "location_id",
      "recommended": true
    }
  ],
  "directorPlan": {
    "format": "${format}",
    "projectTitle": "Project / Series / Song Title",
    "selectedConcept": "Title of active concept",
    "resolution": { "width": ${isVertical ? 576 : 1024}, "height": ${isVertical ? 1024 : 576}, "fps": 24 },
    "crowdTalkIntro": {
      "enabled": false,
      "dialect": "ar_fusha",
      "text": ""
    },
    "characters": [
      { "name": "Character Name", "role": "Lead / Supporting", "fluxPortraitPrompt": "Positive-only FLUX portrait prompt" }
    ],
    "masterFluxPrompt": "Positive-only FLUX/Kontext prompt for the lead visual anchor",
    "stageWideFluxPrompt": "Positive-only FLUX prompt for the establishing location/set/stage",
    "scenes": [
      {
        "sceneNumber": 1,
        "startSec": 0,
        "endSec": 8,
        "type": "establishing | dialogue | reaction | singing_cu | singing_medium | guitar_solo | drums_solo | reel_hook | narrator_broll | grand_finale",
        "cameraLabelAr": "وصف اللقطة بالعربي",
        "dialogueOrLyrics": "الحوار المنطوق أو السرد أو المقطع الغنائي في هذا المشهد",
        "audioSource": "character_voice | narrator_voice | lead_vocal | guitar | drums | music_bed | sfx",
        "ltxPrompt": "Single-paragraph present-tense cinematic LTX 2.5 prompt obeying all rules"
      }
    ]
  }
}`;

  // Smart Brain Router: Use Flagship Gemini 3.1 Pro for deep creative directing (Series, Films, Music Videos, Live Concerts, Docs)
  // and fast/cheap Gemini 3 Flash for quick vertical Taks/Reels & simple sketches!
  const usePro = ['ai_series', 'feature_film', 'short_film', 'music_video', 'live_concert', 'documentary'].includes(format);
  return callVertexGemini({
    model: usePro ? GEMINI_PRO_MODEL : GEMINI_FLASH_MODEL,
    systemInstruction,
    parts,
    responseMimeType: 'application/json',
    temperature: 0.65
  });
}

/**
 * Step 4: Regenerate ONLY a single scene via Gemini 3 Flash (for Per-Scene Regenerate in Montage!).
 */
export async function regenerateSingleScene({ projectTitle, format, scene, instruction = '' }) {
  return callVertexGemini({
    systemInstruction: `You are DomTak.ai Scene Doctor (Gemini 3 Flash). Rewrite ONLY this single scene while strictly obeying DomTak production rules (positive-only visuals, calm first frame, no crowd behind performers, sharp eyes, consistent characters).
Return STRICT JSON:
{
  "sceneNumber": ${Number(scene.sceneNumber || 1)},
  "startSec": ${Number(scene.startSec || 0)},
  "endSec": ${Number(scene.endSec || 8)},
  "type": "${scene.type || 'dialogue'}",
  "cameraLabelAr": "عنوان اللقطة المحدّث بالعربي",
  "dialogueOrLyrics": "الحوار أو الكلمات المحدّثة إن وجدت",
  "audioSource": "${scene.audioSource || 'music_bed'}",
  "ltxPrompt": "New improved single-paragraph cinematic LTX 2.5 prompt"
}`,
    parts: [
      {
        text: `Project: ${projectTitle} (${format})\nCurrent Scene JSON: ${JSON.stringify(scene)}\nCreator Change Request: ${instruction || 'Make this scene visually fresher, more cinematic, with a stronger camera angle while keeping the same characters and continuity.'}`
      }
    ],
    responseMimeType: 'application/json',
    temperature: 0.75
  });
}

/**
 * Step 5: Generate an AI Cover Art Prompt for any Song / Series / Film / Reel via Gemini 3 Flash.
 */
export async function generateCoverPrompt({ title, format, description = '' }) {
  return callVertexGemini({
    systemInstruction:
      'You are an award-winning album & film poster art director. Return STRICT JSON: {"coverFluxPrompt":"Positive-only FLUX.1-dev cover art prompt (NO negative words, ultra-sharp editorial typography or clean visual focal point)","gradient":"from-violet-700 via-fuchsia-900 to-zinc-950"}',
    parts: [
      {
        text: `Create a stunning cover art concept for "${title}" (format: ${format}). Context: ${description}`
      }
    ],
    responseMimeType: 'application/json',
    temperature: 0.7
  });
}

/**
 * Step 6: Ultra-fast Auto-QC (~$0.001) using Gemini 3.8 Flash Vision.
 * Checks if a generated FLUX keyframe has crisp eyes, zero crowd behind performer (when required),
 * and accurately spelled on-screen text/logo before dispatching to LTX 2.5 H100.
 */
export async function verifyImageWithGeminiQC({ imageBase64, mimeType = 'image/png', expectedText = '' }) {
  const cleanB64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
  return callVertexGemini({
    model: GEMINI_FLASH_MODEL,
    systemInstruction:
      'You are a strict cinema Visual QC inspector. Inspect the generated FLUX keyframe and return STRICT JSON: {"passed":true|false,"detectedText":"...","issues":["..."],"reason":"short reason"}. Fail ONLY if requested text is misspelled/garbled or face/eyes are severely distorted.',
    parts: [
      { inlineData: { mimeType, data: cleanB64 } },
      {
        text: expectedText
          ? `Verify this FLUX keyframe: 1) Does the on-screen sign/text cleanly spell "${expectedText}" without garbled letters? 2) Are the eyes/face natural and sharp?`
          : 'Verify this FLUX keyframe: Are the eyes, face, hands, and framing natural, crisp, and ready for cinema video animation?'
      }
    ],
    responseMimeType: 'application/json',
    temperature: 0.1
  });
}

/**
 * Step 7: Self-Evolving AI Audience Persona Brain (Gemini 3.8 Flash — ~$0.0005/run).
 * Infers lifestyle clusters, high-intent ad categories, & personalized content angles from raw behavioral events.
 */
export async function analyzeAudiencePersonaWithGemini({ profile, recentEvents = [] }) {
  return callVertexGemini({
    model: GEMINI_FLASH_MODEL,
    systemInstruction:
      'You are a world-class social media & streaming recommendation/ad-targeting AI (TikTok/YouTube/Meta standard). Given a user audience profile and recent watch/skip/like events, return STRICT JSON: {"inferredAgeBand":"18-24|25-34|35-44|45+|unknown","personaTitleAr":"...","personaTitleEn":"...","highIntentAdCategories":["..."],"recommendedContentAngles":["..."],"fatigueRisk":"low|medium|high"}.',
    parts: [
      {
        text: `Audience Profile: ${JSON.stringify(profile)}\nRecent Behavioral Events: ${JSON.stringify(recentEvents)}`
      }
    ],
    responseMimeType: 'application/json',
    temperature: 0.3
  });
}

/**
 * Step 8: DomTak Auto-Director (Muse-Mode Multi-Reference Batch Storyboard Planner via Gemini 4 Neon Vision).
 * Sees ALL uploaded reference images (@ref_1..N) + optional prompts.txt + user brief and outputs a
 * shot-by-shot batch storyboard enforcing all 17 DomTak Director Rules.
 */
export async function planAutoDirectorBatchWithGemini({
  brief = '',
  promptsText = '',
  format = 'music_video',
  aspectRatio = '16:9',
  assets = [],
  audioAsset = null,
  customRulesText = ''
}) {
  const parts = [];
  // Attach up to 6 reference images so Gemini 4 Vision actually sees every character/location!
  for (const asset of assets.slice(0, 6)) {
    if (asset.localPath && fs.existsSync(asset.localPath)) {
      const ext = path.extname(asset.localPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      const b64 = fs.readFileSync(asset.localPath).toString('base64');
      parts.push({ text: `Reference Asset ${asset.tag} (${asset.filename}):` });
      parts.push({ inlineData: { mimeType: mime, data: b64 } });
    }
  }

  // Attach actual audio file (up to 15MB) so CINA Director LISTENS to real phrase endings, pauses & beat drops!
  let hasAudioAttached = false;
  if (audioAsset?.localPath && fs.existsSync(audioAsset.localPath)) {
    try {
      const stat = fs.statSync(audioAsset.localPath);
      if (stat.size > 0 && stat.size <= 15 * 1024 * 1024) {
        const ext = path.extname(audioAsset.localPath).toLowerCase();
        const audioMime = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : 'audio/mpeg';
        const audioB64 = fs.readFileSync(audioAsset.localPath).toString('base64');
        parts.push({ text: `Master Audio Track (${audioAsset.filename}) — LISTEN carefully to exact vocal phrase endings, pauses, and energy shifts so cuts NEVER land mid-word:` });
        parts.push({ inlineData: { mimeType: audioMime, data: audioB64 } });
        hasAudioAttached = true;
      }
    } catch {
      // non-fatal: proceed without inline audio
    }
  }

  const manifest = assets.map((a) => `${a.tag}: ${a.filename}`).join('\n');
  parts.push({
    text: `Format: ${format} (${aspectRatio})
Audio Track Attached: ${hasAudioAttached ? 'YES — align every cut to real phrase/beat boundaries in the audio!' : 'NO — design pure cinematic narrative pacing (Establishing -> Tracking -> Close-Up -> Climax).'}
Available Reference Assets:
${manifest || 'None (text-to-image)'}

Optional script/notes from creator:
${promptsText || '(none — invent a cohesive, visually diverse cinematic story from the brief and audio!)'}

Creator Brief:
${brief || 'Direct a cohesive, emotionally compelling multi-shot cinematic production with varied camera angles, real visual storytelling, and natural editorial pacing.'}`
  });

  const extraRulesBlock = customRulesText
    ? `\n\nADDITIONAL PROJECT-SPECIFIC RULES (MUST ALSO BE OBEYED):\n${customRulesText}`
    : '';

  const systemInstruction = `You are CINA Director v3 (سينا دايركتور — المخرج سينا), an elite autonomous Hollywood-grade Film, Series & Music Video Director.
You MUST obey ALL 17 universal rules below strictly:
${DIRECTOR_BRAIN_RULES}${extraRulesBlock}

DIRECTING & EDITING INTELLIGENCE (MANDATORY):
1. NEVER repeat the same static camera framing across consecutive shots. Build a REAL visual story arc with diverse shot types: Wide Establishing Shot, Dramatic Tracking/Orbit Shot, Story B-Roll / Atmospheric Action, Expressive Close-Up, Reverse-Shot.
2. AUDIO-AWARE CUTTING: If audio is attached, LISTEN to the audio and set each shot's "audioStartSec" and "durationSec" (4 to 10 seconds) so every cut happens at a NATURAL vocal phrase ending, breath pause, or beat drop — NEVER cut mid-word!
3. SEAMLESS CONTINUITY vs EDITORIAL CUT ("cutMode"):
   - Use "cutMode": "new_angle" when switching to a fresh camera angle, location, B-roll, or character at a natural beat/phrase boundary.
   - Use "cutMode": "continue_seamless" when a single continuous action or long unbroken phrase must continue smoothly from the exact last frame of the previous shot (ZERO jump-cut!).
4. LIP-SYNC FLAG ("isLipSync"):
   - Set "isLipSync": true ONLY on shots where the character is actively singing or speaking on camera (and ALWAYS leave "endFluxPrompt": "" on lip-sync shots so the mouth and background move naturally).
   - Set "isLipSync": false on silent cinematic shots, establishing wide shots, B-roll, or dramatic reaction shots.
5. Preserve exact character identity, face, and hairstyle VERBATIM from @ref_X. Never put random frozen spectators behind the lead subject.
6. PHYSICAL CONTINUITY SUPERVISOR (Rule #18 — MANDATORY): Carry forward a persistent physical state across EVERY consecutive shot! If the character was in rain/sweat/dust in Shot 1–2, then in Shot 3 (even indoors!) you MUST explicitly describe wet/drenched hair, glistening droplets on skin, and rain-soaked jacket in fluxPrompt — NEVER let hair or clothes magically become dry, and NEVER change wardrobe fabric (e.g. cloth blazer -> leather jacket) between shots!

Return STRICT JSON:
{
  "projectTitleAr": "عنوان العمل بالعربي",
  "projectTitleEn": "Project Title in English",
  "directorSummaryAr": "ملخص إخراجي احترافي بالعربي يشرح القصة البصرية وتنوع اللقطات وتوقيت القطع والاستمرارية الفيزيائية",
  "continuityLedger": "Exact wardrobe fabric + hair/weather state carried across all shots (e.g. rain-soaked curly hair + wet matte black blazer over black hoodie)",
  "shots": [
    {
      "shotNumber": 1,
      "refTag": "@ref_1",
      "cutMode": "new_angle",
      "isLipSync": false,
      "cameraLabelAr": "لقطة تأسيسية واسعة...",
      "audioStartSec": 0,
      "durationSec": 6,
      "dialogueOrLyrics": "",
      "fluxPrompt": "Positive-only FLUX.2-klein-4B START keyframe prompt (85-105 words, zero negative words, zero random spectators, preserve exact hairstyle/face verbatim from @ref_X, rich cinematic lighting & composition)",
      "endFluxPrompt": "",
      "ltxPrompt": "Unbroken cinematic LTX 2.5 motion prompt with dynamic camera movement (push-in, tracking, orbit), living background atmosphere (rain, sweeping beams, drifting haze, moving silhouettes), and expressive natural subject motion"
    }
  ]
}
Generate 3 to 8 cohesive, varied shots (or match explicit shot count in creator brief, max 12 shots). Ensure cumulative audioStartSec is contiguous with zero gaps.`;

  try {
    return await callVertexGemini({
      model: GEMINI_DIRECTOR_FAST_MODEL,
      systemInstruction,
      parts,
      responseMimeType: 'application/json',
      temperature: 0.7
    });
  } catch (err) {
    console.warn(`[VertexBrain] ${GEMINI_DIRECTOR_FAST_MODEL} fallback -> ${GEMINI_FLASH_MODEL}:`, err?.message);
    return callVertexGemini({
      model: GEMINI_FLASH_MODEL,
      systemInstruction,
      parts,
      responseMimeType: 'application/json',
      temperature: 0.7
    });
  }
}
