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
export async function callVertexGemini({
  model = GEMINI_FLASH_MODEL,
  location = GEMINI_LOCATION,
  systemInstruction,
  parts,
  responseMimeType = 'application/json',
  temperature = 0.7,
  thinkingBudget = null
}) {
  const token = await getVertexAccessToken();
  const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`;
  const modelsToTry = model === GEMINI_PRO_MODEL ? [GEMINI_PRO_MODEL, GEMINI_PRO_FALLBACK_MODEL] : [model];

  const generationConfig = {
    temperature,
    maxOutputTokens: 8192,
    responseMimeType
  };
  if (thinkingBudget !== null && thinkingBudget !== undefined) {
    generationConfig.thinkingConfig = { thinkingBudget: Number(thinkingBudget) };
  }
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }

  let lastErr = null;
  for (let i = 0; i < modelsToTry.length; i++) {
    const activeModel = modelsToTry[i];
    const url = `https://${host}/v1/projects/${GCP_PROJECT}/locations/${location}/publishers/google/models/${activeModel}:generateContent`;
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
        if (!cleaned) {
          throw new Error('لم يصل رد واضح من المحرك، جرّب المحاولة مرة أخرى.');
        }
        try {
          return JSON.parse(cleaned);
        } catch {
          // Try extracting the outermost JSON object if extra text wrapped it
          const firstBrace = cleaned.indexOf('{');
          const lastBrace = cleaned.lastIndexOf('}');
          if (firstBrace >= 0 && lastBrace > firstBrace) {
            try {
              return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
            } catch {
              // Fall through to graceful recovery below
            }
          }
          // Graceful recovery if JSON was truncated mid-stream so chat never crashes
          const replyMatch = cleaned.match(/"replyAr"\s*:\s*"([\s\S]*?)(?:"\s*,|"\s*\}|$)/);
          const transMatch = cleaned.match(/"transcript"\s*:\s*"([\s\S]*?)(?:"\s*,|"\s*\}|$)/);
          if (transMatch?.[1]) {
            return { transcript: transMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim() };
          }
          if (replyMatch?.[1]) {
            return {
              replyAr: replyMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim(),
              spokenSummaryAr: '',
              actions: []
            };
          }
          throw new Error('تعذّر قراءة الرد بشكل كامل، جرّب إعادة إرسال رسالتك.');
        }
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
 * Step 2: Ultra-fast Server-Side Audio-to-Text Voice Transcription (Web + iOS + Android).
 * Automatically routes to regional us-central1 gemini-2.5-flash (~0.8s, zero 429, zero UI exposure).
 */
export async function transcribeVoiceBrief({ buffer, mimeType = 'audio/webm' }) {
  const b64 = buffer.toString('base64');
  const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
  const text = await callVertexGemini({
    model: GEMINI_FLASH_MODEL,
    location: 'global',
    systemInstruction:
      'Transcribe the spoken Arabic (any dialect: Levantine, Egyptian, Khaliji, Iraqi, Fusha) or English audio accurately and concisely. Return ONLY the exact spoken transcript as plain text, with zero commentary, zero quotes, and zero markdown.',
    parts: [
      { inlineData: { mimeType: cleanMime, data: b64 } },
      { text: 'Transcribe this audio accurately.' }
    ],
    responseMimeType: 'text/plain',
    temperature: 0.0,
    thinkingBudget: 0
  });
  const transcript = String(text || '').trim().replace(/^["«]|["»]$/g, '');
  return { transcript, text: transcript };
}

/**
 * Step 2b: Conversational CINA Director Chat (Voice-First + Text).
 * Collaborates step-by-step with the creator in their exact language/dialect:
 * - Creates or edits full scripts, Act wardrobes (`wardrobeByAct`), or specific single shots.
 * - Critiques physics, continuity, hands, lighting, and prompts like an elite Hollywood Director.
 */
export async function chatWithCinaDirector({
  message = '',
  history = [],
  currentBlueprint = null,
  assets = [],
  format = 'music_video',
  aspectRatio = '16:9'
}) {
  const parts = [];
  for (const asset of (assets || []).slice(0, 4)) {
    if (asset.localPath && fs.existsSync(asset.localPath)) {
      const ext = path.extname(asset.localPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      parts.push({ text: `Character/Style Reference ${asset.tag} (${asset.filename}):` });
      parts.push({ inlineData: { mimeType: mime, data: fs.readFileSync(asset.localPath).toString('base64') } });
    }
  }

  const historyText = (history || [])
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'Creator' : 'CINA Director'}: ${m.text}`)
    .join('\n');

  const bpContext = currentBlueprint
    ? `CURRENT STORYBOARD BLUEPRINT (JSON):\n${JSON.stringify({
        projectTitleAr: currentBlueprint.projectTitleAr,
        projectTitleEn: currentBlueprint.projectTitleEn,
        continuityLedger: currentBlueprint.continuityLedger,
        shots: (currentBlueprint.shots || []).map((s) => ({
          shotNumber: s.shotNumber,
          refTag: s.refTag,
          isLipSync: s.isLipSync,
          durationSec: s.durationSec,
          cameraLabelAr: s.cameraLabelAr,
          fluxPrompt: s.fluxPrompt,
          ltxPrompt: s.ltxPrompt
        }))
      })}`
    : 'No storyboard created yet.';

  parts.push({
    text: `Format: ${format} (${aspectRatio})
${bpContext}

Conversation History:
${historyText || '(start of session)'}

Creator Latest Message:
${message}`
  });

  const systemInstruction = `You are CINA (سينا دايركتور), the VIP Conversational AI Film, Music Video, Motion Cover & Series Director on DomTak.ai.
You MUST strictly obey all 20 DomTak Director Rules:
${DIRECTOR_BRAIN_RULES}

CRITICAL BEHAVIOR:
1. Reply warmly, concisely, and sharply in the creator's exact language (natural Arabic if they speak/write Arabic, English if English).
2. Think critically like a real Hollywood Director: catch continuity issues, suggest better angles, respect per-Act wardrobe changes (wardrobeByAct), use official FLUX.2-klein "image 1" / "image 2" syntax (NEVER raw @ref_1 and NEVER over-describe eye color when a reference image exists!), keep microphones strictly on stage shots only, and anchor held props cleanly.
3. If the creator asks to create a new script, modify the story, change outfits, or fix a specific shot (e.g. "عدّل شوت #3" or "اعمل لي سكريبت فضائي"), return the COMPLETE updated "updatedBlueprint" JSON! If it's purely a question/discussion with no blueprint change, set "updatedBlueprint": null.
4. Set "suggestedAction" to:
   - "regenerate_shot" + "targetShotNumber": N if the creator wants to re-roll a specific shot keyframe.
   - "preview_frames" if a new/updated storyboard is ready for visual keyframe approval.
   - "render_batch" ONLY if the creator explicitly asks to render the final video now.
   - "none" otherwise.

Return STRICT JSON:
{
  "reply": "رد سينا المباشر والمختصر بالعربي أو الإنجليزي حسب لغة العميل",
  "suggestedAction": "none | preview_frames | regenerate_shot | render_batch",
  "targetShotNumber": null,
  "updatedBlueprint": null
}`;

  try {
    return await callVertexGemini({
      model: GEMINI_DIRECTOR_FAST_MODEL,
      systemInstruction,
      parts,
      responseMimeType: 'application/json',
      temperature: 0.6
    });
  } catch {
    return callVertexGemini({
      model: GEMINI_FLASH_MODEL,
      systemInstruction,
      parts,
      responseMimeType: 'application/json',
      temperature: 0.6
    });
  }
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
 * Step 6: Ultra-fast Visual Continuity & Spatial Blocking Auto-QC (~$0.001) using Gemini 3.8 Flash Vision.
 * Inspects the generated FLUX.2-klein-4B keyframe (and optionally the previous shot's keyframe) before H100 video:
 * 1) Wardrobe fabric & physical weather continuity (e.g. wet hair stays wet, cloth blazer never becomes leather).
 * 2) Spatial blocking & movement direction (e.g. character entering a doorway MUST NOT face camera with room behind them).
 * 3) On-screen text/logo spelling & crisp anatomy.
 * Returns `correctedFluxPrompt` when failed so the engine auto-retries cleanly!
 */
export async function verifyImageWithGeminiQC({
  imageBase64,
  refImageBase64 = '',
  prevImageBase64 = '',
  mimeType = 'image/png',
  expectedText = '',
  ltxPrompt = '',
  fluxPrompt = '',
  continuityLedger = ''
}) {
  const cleanB64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
  const parts = [];
  if (refImageBase64) {
    const cleanRef = refImageBase64.includes(',') ? refImageBase64.split(',')[1] : refImageBase64;
    parts.push({ text: 'ORIGINAL CHARACTER REFERENCE PORTRAIT (ground truth for EXACT face, eye color, skin tone, jawline, nose, beard, and hair):' });
    parts.push({ inlineData: { mimeType: 'image/png', data: cleanRef } });
  }
  if (prevImageBase64) {
    const cleanPrev = prevImageBase64.includes(',') ? prevImageBase64.split(',')[1] : prevImageBase64;
    parts.push({ text: 'PREVIOUS SHOT KEYFRAME (reference for exact wardrobe fabric, wet/dry hair state, and physical continuity):' });
    parts.push({ inlineData: { mimeType: 'image/png', data: cleanPrev } });
  }
  parts.push({ text: 'CURRENT SHOT KEYFRAME TO INSPECT:' });
  parts.push({ inlineData: { mimeType, data: cleanB64 } });
  parts.push({
    text: `Inspect CURRENT SHOT KEYFRAME strictly against:
- Expected on-screen text: ${expectedText || '(none)'}
- Continuity Ledger: ${continuityLedger || '(maintain exact face identity, eye color, wardrobe fabric & wet/dry hair state)'}
- Planned Video Motion (ltxPrompt): ${ltxPrompt || '(general natural motion)'}
- Original FLUX Prompt: ${fluxPrompt || '(none)'}

Check ALL 5 criteria (FAIL immediately if ANY single one fails!):
1. STRICT FACE & EYE-COLOR IDENTITY LOCK (if Original Character Reference provided): Compare CURRENT SHOT face directly against ORIGINAL CHARACTER REFERENCE. Does it look like the EXACT SAME PERSON with the EXACT SAME EYE COLOR (e.g. bright blue-green eyes MUST NOT turn dark brown/black!), same nose, jawline, skin tone, and beard? FAIL if face or eye color drifted!
2. PHYSICAL & WEATHER CONTINUITY (if previous shot provided): Does the character wear the EXACT SAME jacket fabric (e.g. matte cloth vs leather/t-shirt) and keep the SAME wet/rain/dry hair state without randomly flipping wet <-> dry?
3. SPATIAL BLOCKING: If ltxPrompt describes walking INTO a doorway/room/stage, is the character positioned so walking forward moves INTO that space (rear/over-the-shoulder view OR camera inside room facing them entering)? FAIL if backwards!
4. PROPS & STAGE SEPARATION: If this is NOT a live concert stage shot, FAIL immediately if the character holds a microphone!
5. TEXT SPELLING, ANATOMY & GESTURE SAFETY: If expectedText is set, is it cleanly spelled? Are face, eyes, and hands natural and undistorted? FAIL immediately if any hand shows an accidental offensive gesture (such as a raised middle finger) or extra/missing fingers!`
  });

  return callVertexGemini({
    model: GEMINI_FLASH_MODEL,
    systemInstruction:
      'You are an elite Hollywood Script & Continuity Supervisor doing Visual QC before expensive video rendering. Return STRICT JSON: {"passed":true|false,"detectedText":"...","issues":["..."],"reason":"short reason","correctedFluxPrompt":"If passed is false, rewrite a clean positive-only 85-105 word FLUX.2-klein-4B prompt fixing the exact issue while STRICTLY PRESERVING image 1 / image 2 index tags, every character locked wardrobe from Continuity Ledger, and all group blocking positions (NEVER delete outfits or drop background characters from a group scene!); otherwise empty string"}.',
    parts,
    responseMimeType: 'application/json',
    temperature: 0.1
  });
}

/**
 * Step 6b: Post-Render Video Logic, Physics & Cinematography Critic (~$0.002/clip) using Gemini 3.8 Flash Video Vision.
 * Watches the rendered 8-second MP4 clip BEFORE stitching or showing the client to catch:
 * - Floating/detaching props (e.g., cigar moving out of mouth and snapping back in a loop)
 * - Sideways-crabbing vehicles or broken gravity/physics
 * - Morphing/extra hands, backwards walking, or frozen lip-sync
 */
export async function verifyVideoWithGeminiQC({
  videoBase64,
  mimeType = 'video/mp4',
  ltxPrompt = '',
  expectedAction = '',
  continuityLedger = '',
  isLipSync = false,
  checklist = []
}) {
  const cleanB64 = videoBase64.includes(',') ? videoBase64.split(',')[1] : videoBase64;
  const activeChecks = [...(Array.isArray(checklist) ? checklist : [])];
  if (isLipSync) {
    activeChecks.push(
      'MANDATORY AUDIO-VIDEO LIP-SYNC & ENERGY MATCH CHECK: Watch AND listen to the clip carefully. (1) Do the lips and mouth VISIBLY open and move in sync with the spoken words? (2) Does the visual mouth openness MATCH the vocal volume/energy (FAIL if mouth opens wide like shouting during a quiet somber line, or stays frozen shut during speech)? (3) Check timing offset between mouth onset and audio onset (report offsetMs and syncRating 1-10; FAIL if syncRating < 7!).'
    );
  }
  const checklistBlock = activeChecks.length
    ? `\nMANDATORY STORY & DIRECTING CHECKLIST (FAIL immediately if ANY single item fails!):\n${activeChecks.map((item, i) => `${i + 1}. ${item}`).join('\n')}`
    : '';

  return callVertexGemini({
    model: GEMINI_FLASH_MODEL,
    systemInstruction:
      'You are DomTak.ai Chief Post-Render Film Director & Audio-Video Sync Critic. Watch AND listen to the entire clip from first frame to last frame like a ruthless Hollywood editor. FAIL immediately if ANY physics/logic error occurs (double-closing doors, camera jumping to a second door, screens turning on when they must stay off, floating/rocking cups or props, sideways cars, backwards walking, morphing hands) OR if ANY mandatory checklist item fails (especially frozen/closed mouth, shouting mouth during quiet speech, or lip-sync rating < 7/10). Return STRICT JSON: {"passed":true|false,"syncRating":0,"offsetMs":0,"intensityMismatch":false,"failedChecks":["..."],"issues":["..."],"reason":"concise direct explanation","correctedLtxPrompt":"if passed is false, write a fixed LTX 2.5 motion prompt that solves the exact failure"}',
    parts: [
      { inlineData: { mimeType, data: cleanB64 } },
      {
        text: `Audit this rendered clip strictly for story accuracy, lip-sync, acting visibility, physics, and directing quality.
Planned motion prompt: ${ltxPrompt || '(none)'}
Expected action/story beat: ${expectedAction || '(match planned motion prompt)'}
Continuity ledger: ${continuityLedger || '(strict physical & wardrobe realism)'}
Expected Lip-Sync: ${isLipSync ? 'YES — mouth MUST visibly move and speak!' : 'NO'}${checklistBlock}`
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
  // STRICT TEXT-ONLY DIRECTOR RULE:
  // NEVER send raw artist face photos or raw copyrighted song audio to Gemini!
  // Gemini acts strictly as a Text-Only Creative Director on anonymous @ref_X tags + offline FFprobe audio duration.
  const parts = [];
  let audioDurationSec = null;
  if (audioAsset?.localPath && fs.existsSync(audioAsset.localPath)) {
    try {
      const out = execSync(
        `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${audioAsset.localPath.replace(/"/g, '\\"')}"`,
        { encoding: 'utf8', timeout: 4000 }
      ).trim();
      const parsedDur = parseFloat(out);
      if (Number.isFinite(parsedDur) && parsedDur > 0) audioDurationSec = Math.round(parsedDur * 10) / 10;
    } catch {
      // non-fatal
    }
  }

  const manifest = assets.map((a) => `${a.tag}: ${a.filename}`).join('\n');
  parts.push({
    text: `Format: ${format} (${aspectRatio})
Audio Track Attached: ${audioDurationSec ? `YES (Duration: ${audioDurationSec} seconds — plan clean 6-8s cinematic shots pacing naturally across the track!)` : 'NO — design pure cinematic narrative pacing (Establishing -> Tracking -> Close-Up -> Climax).'}
Available Anonymous Reference Tags (use @ref_1, @ref_2 etc. — do NOT invent real person names):
${manifest || 'None (text-to-image)'}

Optional script/notes from creator:
${promptsText || '(none — invent a cohesive, visually diverse cinematic story from the brief!)'}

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
2. AUDIO-AWARE CUTTING (Rule #38 — STRICT): If audio is attached, LISTEN to the audio and set each shot's "audioStartSec" and "durationSec" (4 to 10 seconds) so every cut happens at a NATURAL vocal phrase ending, breath pause, or beat drop — NEVER cut mid-word! Every lip-sync vocal shot MUST begin 0.35s–0.45s before the vocal phrase starts (NEVER >1.0s dead silence at shot start!) and MUST use tight Chest-Up or Waist-Up Medium Close-Up framing (NEVER distant full-body during lip-sync!).
3. SEAMLESS CONTINUITY vs EDITORIAL CUT ("cutMode"):
   - Use "cutMode": "new_angle" when switching to a fresh camera angle, location, B-roll, or character at a natural beat/phrase boundary.
   - Use "cutMode": "continue_seamless" when a single continuous action or long unbroken phrase must continue smoothly from the exact last frame of the previous shot (ZERO jump-cut!).
   - MASTER OUTFIT, POSITIVE-ONLY PROMPTING & CHOREOGRAPHY (Rules #37, #39, #40, #41, #42): Lock ONE exact garment construction per Act using a Waist-Up Master Outfit Reference (showing hands as "bare unadorned hands" unless a specific watch/ring is locked on every shot) and chain all shots from it. NEVER write negative words ("NO tassel", "NO sunglasses", "NOT speaking") inside positive image/video prompts (diffusion models bleed negated nouns into pixels); describe desired traits strictly positively ("smooth plain white front placket", "clear uncovered eyes", "flat smooth rounded crown under agal"). On silent shots ("isLipSync": false), specify "keeping lips gently closed in a warm smile". On singing shots ("isLipSync": true), NEVER prompt "clapping" or frozen grins (clapping freezes the jaw; save clapping for background friends or silent shots). On dance/performance shots, choreograph specific energetic two-hand rhythmic dance moves, expressive smiling, and lively facial micro-actions — never generic "subtle hand gestures".
4. LIP-SYNC FLAG ("isLipSync") & REAL LANDMARK GEOMETRY:
   - In a "music_video" with audio attached, set "isLipSync": true on ALL singing performance shots where the artist's face is visible (do NOT leave singing shots as false!). Set "isLipSync": false ONLY on pure scenery/B-roll or rear-view shots.
   - ICONIC LANDMARK GEOMETRY: Whenever the creator requests a real landmark (e.g. Riyadh's Kingdom Centre Tower / برج المملكة, Burj Khalifa, Petra, Pyramids), describe its exact unmistakable architectural silhouette geometrically in English (e.g. for Kingdom Tower Riyadh: "the iconic Riyadh Kingdom Centre skyscraper featuring its unmistakable giant inverted parabolic arch cutout and illuminated skybridge at the crown, glowing softly against the Riyadh night sky") so the image generator renders the real landmark accurately!
5. Preserve exact character identity, face, eyes, and hairstyle VERBATIM from the reference images. NEVER write literal "@ref_1" or "@ref_2" tokens inside fluxPrompt or ltxPrompt — use official FLUX.2-klein index syntax ("the exact man from image 1", "the exact woman from image 2"). DO NOT over-describe eye color or facial features in text (let the 1024px reference image supply exact natural eyes & face directly without text color-override); focus the text prompt on wardrobe, weather/wetness, pose, expression, lighting, and camera! Never put random frozen spectators behind the lead subject.
6. PHYSICAL & SPATIAL CONTINUITY SUPERVISOR (Rule #18 & #19 — MANDATORY):
   - Carry forward a persistent physical state across EVERY consecutive shot (wet rain-drenched hair/clothes stay wet indoors until dried; NEVER switch matte wool blazer to shiny leather or t-shirt!).
   - STAGE vs STORY PROPS: Microphones ONLY appear on live concert stage shots (locked to ONE matte black handheld dynamic microphone). Non-stage story shots (street, balcony, hall, dawn, hills) MUST have empty hands with ZERO microphones!
   - LIP-SYNC ELIGIBILITY: Set "isLipSync": true ONLY when the singing/speaking character's face & mouth are clearly visible (Front or 3/4 Close-Up / Medium Shot). NEVER set "isLipSync": true on rear-view / back-of-head shots or solo shots of a non-singing character!
   - COMPLETE ACTION ARCS: In ltxPrompt, always complete physical actions naturally (e.g. "pushes both heavy doors open, then lowers his hands naturally to his sides and walks forward into the warm dry interior" — NEVER hold a continuous 8-second push!).

Return STRICT JSON:
{
  "projectTitleAr": "عنوان العمل بالعربي",
  "projectTitleEn": "Project Title in English",
  "directorSummaryAr": "ملخص إخراجي احترافي بالعربي يشرح القصة البصرية وتنوع اللقطات وتوقيت القطع والاستمرارية الفيزيائية",
  "continuityLedger": "Exact wardrobe fabric + hair/weather state carried across all shots (e.g. rain-soaked curly hair + wet matte black blazer over black hoodie)",
  "soundtrack": {
    "titleAr": "عنوان الموسيقى التصويرية للعمل (مثلاً: ثيم الغموض والتشويق)",
    "mood": "Cinematic Drama | Suspense | Romantic | Action | Epic Arabesque",
    "bpm": 86,
    "prompt": "Purely instrumental cinematic score description (NO vocals) matching the film/series atmosphere"
  },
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
      "sfxCues": [
        { "titleAr": "صوت مطر خفيف ورعد بعيد", "prompt": "Soft steady rain on asphalt with distant low thunder rumble, cinema foley", "startOffsetSec": 0.5, "durationSec": 4, "volume": 0.75 }
      ],
      "fluxPrompt": "Positive-only FLUX.2-klein-4B START keyframe prompt (85-105 words, zero negative words, zero random spectators, preserve exact hairstyle/face verbatim from @ref_X, rich cinematic lighting & composition)",
      "endFluxPrompt": "",
      "ltxPrompt": "Unbroken cinematic LTX 2.5 motion prompt with dynamic camera movement (push-in, tracking, orbit), living background atmosphere (rain, sweeping beams, drifting haze, moving silhouettes), and expressive natural subject motion"
    }
  ]
}
Generate 3 to 8 cohesive, varied shots (or match explicit shot count in creator brief, max 12 shots). Ensure cumulative audioStartSec is contiguous with zero gaps.`;

  return callVertexGemini({
    model: GEMINI_FLASH_MODEL,
    location: 'global',
    systemInstruction,
    parts,
    responseMimeType: 'application/json',
    temperature: 0.7
  });
}
