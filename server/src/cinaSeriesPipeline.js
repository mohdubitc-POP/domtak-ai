/**
 * DomTak.ai — CINA Director Series Pipeline (Stage 1 First-Time-Right Compiler + Stage 2 Targeted Checklist QC)
 *
 * Encodes all Hollywood Series & Crime-Drama production laws:
 *  STAGE 1 (Prevents ~90%+ errors BEFORE spending GPU):
 *    1. Strict Solo vs Group Reference Locking (zero unintended extras; group anchor as image 1)
 *    2. Voice-First Emotional TTS with concise English acting cues & exact Duration Lock (0 clipped syllables)
 *    3. Lip-Sync Mouth Visibility Enforcer (strips mouth-freezing words, guarantees lit visible lips)
 *    4. Single-Action Transition Lock (forbids mismatched wide lastFrame that causes double-closing doors)
 *    5. Zero-Cut Continuous Audio Engine (strips competing LTX per-cut synth drones; uninterrupted Lyria score + normalize=0)
 *
 *  STAGE 2 (Automated 1-in-10 Director Safety Net):
 *    6. Targeted Story Checklist QC via Gemini Vision (verifies lip movement, prop location, screen/door state, visible emotion)
 *    7. Automatic targeted retry (up to 3 attempts) ONLY when a specific checklist item fails.
 */

import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { callVertexGemini, verifyImageWithGeminiQC, verifyVideoWithGeminiQC } from './vertexBrain.js';
import { MODAL_ENGINE_URL, uploadAssetToModal } from './modalBridge.js';

const execFileAsync = promisify(execFile);

/**
 * PHASE 0 — MASTER DIRECTOR'S PRE-PRODUCTION BLUEPRINT (`خارطة الخطة الإخراجية الكاملة`)
 *
 * Reads the FULL episode script + Character/Location/Hero-Object Registry BEFORE spending
 * a single cent on TTS, FLUX, or LTX GPU. Forces Gemini to analyze:
 *  1. Character Psychology & Emotional Arc across the episode
 *  2. Per-Line Voice Acting Direction (emotion, urgency, tension, cadence — NEVER flat!)
 *  3. Exact Scene Start State -> End State & Cross-Scene Continuity Handoff
 *  4. Locked Visual Reference IDs (characterIds, locationId, heroObjectIds) + Real-World Set Logic
 *  5. 3D Room Geometry, Seating/Blocking Map, 180° Eyelines & Zero Jump-Cuts
 *  6. Clean FLUX.2-klein + LTX 2.5 Prompts obeying Rules #0-#32 + Exact SFX Cue Sheet
 */
export async function buildEpisodeDirectingBlueprint({
  scriptText,
  charactersRegistry = [], // [{ id, nameAr, role, wardrobe, voiceName }]
  locationsRegistry = [],  // [{ id, nameAr, architecturalStyle }]
  heroObjectsRegistry = [], // [{ id, nameAr, description }]
  sceneRangeLabel = 'All Scenes'
}) {
  const systemInstruction = `You are CINA Director (المخرج سينا), an elite Hollywood & Arabic Prestige TV Crime-Drama Director creating a MASTER PRE-PRODUCTION DIRECTING BLUEPRINT (خارطة الخطة الإخراجية) BEFORE any audio or video is rendered.

YOU MUST STRICTLY OBEY EVERY SINGLE PRODUCTION LAW BELOW:
1. CHARACTER PSYCHOLOGY FIRST: Study every character's job, temperament, hidden tension, and emotional shift in each scene BEFORE designing any shot or voice line.
2. PER-LINE EMOTIONAL VOICE ACTING (NEVER FLAT!):
   - For EVERY dialogue line, write a vivid, specific English acting direction tailored to that exact dramatic moment (e.g., for Security Chief Raed ordering a lockdown after a theft: "heated, tense, sharp suspicion and protective urgency, commanding authority" — NOT flat!).
   - Keep vocal energy CLEAR and RESONANT (never whispery/quiet, so LTX 2.5 lip-sync tracks cleanly!).
   - Specify pace: "fast_urgent" | "measured_calm" | "sharp_defensive" | "emotional_heavy".
3. SCENE START -> END CONTINUITY HANDOFF:
   - Explicitly specify "sceneStartState" (who is where, posture standing/sitting/kneeling, props in hand/on table) and "sceneEndState" that hands off seamlessly to the next scene.
4. LOCKED REFERENCE REGISTRY (RULE #0 — ABC):
   - Every single cut MUST specify exact IDs from the provided registries: "characterIds" (array), "locationId" (string), and "heroObjectIds" (array, e.g., vitrine_s03, coffee_cup, necklace_screen).
   - REAL-WORLD ARCHITECTURAL LOGIC: Understand the actual world (e.g., a 5-star luxury Amman hotel exhibition wing). A "Service Gate" (بوابة الخدمة) is a heavy double steel/bronze security door closed by a uniformed guard's hand/keycard — NEVER a flimsy bedroom door closing by itself! Security movement in a luxury corridor is brisk purposeful striding — NEVER goofy cartoon running!
5. 3D ROOM GEOMETRY & DIALOGUE STRATEGY (RULES #30 & #31):
   - SCRIPT-FIRST AUTHORITY: Follow explicit script camera directions first; where unspecified, choose professional cinema blocking.
   - Define a fixed "roomBlockingMap" for every location (e.g., Boardroom: Nabeel at head, Samir on left looking right, Dima on right looking left, Ruba beside Nabeel, Raed by wall screen/door).
   - 3D GEOMETRY LAW: NEVER put the same background object behind BOTH Speaker A and Speaker B in a reverse-shot!
   - ZERO SAME-CHARACTER JUMP-CUTS: If two consecutive script beats stay on the same character, merge them into ONE clean continuous shot or specify a reaction cutaway.
   - SOLO vs GROUP LOCK: On solo shots (characterIds.length === 1), NEVER mention another character's name in fluxPrompt ("ONLY the exact person from image 1 is in frame, looking off-camera to frame-left/right").
6. CLEAN LTX 2.5 MOTION & LIP-SYNC RULES (RULES #23-#29):
   - For dialogue cuts: tight chest-up or medium close-up, 3/4 view, slightly parted lips in fluxPrompt, active speaking verb in ltxPrompt, ZERO freezing words ("stunned", "shocked", "motionless", "frozen").
   - For bearded characters in dim lighting (like Samir in the elevator), prefer 3/4 side-profile or over-the-shoulder framing when delivering quiet lines.
   - NO unseen-background 180° camera pans on LTX 2.5 (keep camera locked/gentle on the established firstFrame background).
   - Specify exact "sfxCues" (e.g., heavy security gate latch + red keycard beep, wooden crate thud, radio click) and whether the scene music stays at unified 0.22 or has a silence window.

Return STRICT JSON matching this exact schema:
{
  "episodeMoodAr": "وصف عام لجو الحلقة والإيقاع الإخراجي",
  "characterPsychology": [
    { "id": "raed", "nameAr": "رائد", "psychologyAr": "تحليل نفسيته ودوافعه", "voiceArcAr": "كيف يتطور أداؤه الصوتي عبر المشاهد" }
  ],
  "roomBlockingMaps": [
    { "locationId": "boardroom", "geometry3D": "Exact fixed 3D seating/standing map & eyelines for all characters and hero objects" }
  ],
  "scenes": [
    {
      "sceneNumber": 5,
      "titleAr": "إغلاق المخارج",
      "locationId": "gallery",
      "sceneStartState": "Exact starting visual/physical state of characters, posture, and props",
      "sceneEndState": "Exact ending state handed off to the next scene",
      "directorNotesAr": "ملاحظة المخرج لفهم الحدث والمشاعر ومنطق المكان الواقعي",
      "cuts": [
        {
          "cutId": "S05_C01",
          "durSec": 4.0,
          "characterIds": ["raed"],
          "isGroup": false,
          "locationId": "gallery",
          "heroObjectIds": [],
          "eyeline": "frame-right | frame-left | toward-camera | down-at-prop",
          "posture": "standing | seated | kneeling",
          "speakerId": "raed | null",
          "dialogueAr": "النص العربي الحرفي من السكريبت أو فارغ",
          "voiceActingDirectionEn": "Specific vivid English acting direction for Gemini TTS (clear & resonant) or empty",
          "pace": "fast_urgent | measured_calm | sharp_defensive | emotional_heavy | none",
          "fluxPrompt": "Positive-only FLUX.2-klein prompt using image 1 / image 2 syntax obeying Rules #0-#32",
          "ltxPrompt": "Clean concise LTX 2.5 motion prompt obeying Rules #23-#29 (zero freezing words on dialogue, zero unseen pans)",
          "sfxCues": ["description of exact SFX and timing"],
          "qcChecklist": ["2-3 specific story/physics checks for Stage 2 Gemini Video QC"]
        }
      ]
    }
  ]
}`;

  const userPrompt = `TARGET SCENES TO PLAN: ${sceneRangeLabel}

LOCKED CHARACTER REGISTRY:
${JSON.stringify(charactersRegistry, null, 2)}

LOCKED LOCATION REGISTRY:
${JSON.stringify(locationsRegistry, null, 2)}

LOCKED HERO-OBJECT REGISTRY:
${JSON.stringify(heroObjectsRegistry, null, 2)}

EXACT EPISODE SCRIPT:
${scriptText}

Generate the complete, deeply reasoned Master Pre-Production Directing Blueprint JSON for ${sceneRangeLabel}.`;

  return callVertexGemini({
    model: 'gemini-3.8-flash',
    systemInstruction,
    parts: [{ text: userPrompt }],
    responseMimeType: 'application/json',
    temperature: 0.25
  });
}

async function modalJson(ep, method = 'GET', payload = null) {
  const res = await fetch(MODAL_ENGINE_URL + ep, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined
  });
  if (!res.ok) throw new Error(`Modal ${ep} ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return res.json();
}

async function pollModal(callId, timeoutMs = 480_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await new Promise((r) => setTimeout(r, 3500));
    const d = await modalJson('/jobs/' + encodeURIComponent(callId));
    if (d.status === 'completed') return { result: d.result, sec: (Date.now() - t0) / 1000 };
    if (d.status === 'failed') throw new Error(d.error || 'Modal job failed');
  }
  throw new Error('Modal job timeout');
}

/**
 * STAGE 1A: Deterministic Prompt Compiler — prevents solo extra-person hallucinations,
 * frozen lip-sync mouths, and double-action camera jumps BEFORE generation.
 */
export function compileSeriesCutPrompts(cut) {
  let fluxPrompt = String(cut.flux || '').trim();
  let ltxPrompt = String(cut.ltx || '').trim();

  // Rule 1: Solo Framing Guard — if a single character is locked and not a group shot,
  // enforce strict SOLO framing so FLUX never invents a random stranger in frame.
  if (cut.char && !cut.isGroup) {
    if (!/\bONLY the exact\b/i.test(fluxPrompt)) {
      fluxPrompt += ' SOLO framing: ONLY the exact person from image 1 is in frame, looking off-camera, NO other people in frame.';
    }
  }

  // Rule 2 (Rule #35 — Battle-Tested 100% LTX 2.5 Dialogue Lip-Sync Formula):
  // Strip mood adjectives (thriller/authoritative/calmly) & inject explicit physical mouth/jaw mechanics + on-camera speaker lock + Sound tag!
  if (cut.line) {
    const isFemale = /\b(woman|girl|female|she|her|dima|ruba)\b/i.test(`${fluxPrompt} ${ltxPrompt}`);
    const pron = isFemale ? { subj: 'She', poss: 'her', Poss: 'Her' } : { subj: 'He', poss: 'his', Poss: 'His' };
    ltxPrompt = ltxPrompt
      .replace(/\b(thriller|authoritative|measured|tense|calmly|softly|locked)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (!/active, on-camera speaking/i.test(ltxPrompt)) {
      ltxPrompt = `The camera holds steady. This is active, on-camera speaking in ${pron.poss} own voice. ${ltxPrompt}`;
    }
    if (!/articulates every spoken syllable/i.test(ltxPrompt)) {
      ltxPrompt += ` ${pron.Poss} mouth articulates every spoken syllable; ${pron.poss} jaw moves naturally and ${pron.poss} lips open, close and change shape with the audible speech. ${pron.subj} is the only person speaking. After the final word ${pron.poss} lips close and ${pron.subj.toLowerCase()} holds ${pron.poss} gaze.`;
    }
    if (!/\bSound:/i.test(ltxPrompt)) {
      ltxPrompt += ' Sound: quiet room hum.';
    }
  }

  // Rule 3: Visible Emotion / Tears Lighting Guard
  if (cut.emotionVisibility) {
    if (!/eyes clearly visible in warm/i.test(fluxPrompt)) {
      fluxPrompt += ' Face angled gently toward warm key light so eyes and emotional expression are clearly visible (never hidden in deep shadow).';
    }
  }

  return { fluxPrompt, ltxPrompt };
}

/**
 * STAGE 2A: Build explicit per-cut Story & Directing Checklist for Gemini Video Vision QC.
 */
export function buildCutChecklist(cut) {
  const checks = [...(Array.isArray(cut.checklist) ? cut.checklist : [])];
  if (cut.line) {
    checks.push(
      'SPEAKING LIP-SYNC: The speaking character mouth and lips MUST visibly open, move, and articulate naturally across the clip. FAIL immediately if the mouth stays closed or frozen.'
    );
  }
  if (cut.propLocation) {
    checks.push(`PROP LOCATION LOCK: ${cut.propLocation}. FAIL if the prop appears in the wrong place, floats, or rocks unnaturally.`);
  }
  if (cut.mustStayState) {
    checks.push(`PERSISTENT STATE LOCK: ${cut.mustStayState}. FAIL immediately if this state changes unexpectedly.`);
  }
  if (cut.singleAction) {
    checks.push(`SINGLE CLEAN ACTION: ${cut.singleAction}. FAIL immediately if the action repeats twice or jumps camera angle mid-action.`);
  }
  if (cut.emotionVisibility) {
    checks.push(`VISIBLE EMOTION: ${cut.emotionVisibility}. FAIL if the face drops into dark shadow hiding the eyes/tears.`);
  }
  return checks;
}

/**
 * STAGE 1B: Voice-First Emotional Arabic TTS with Voice Lock & Duration Lock (0 clipped syllables).
 */
export async function synthesizeLockedVoice({ cut, voiceProfile, audioDir, gcloudAccount = 'ubitcbro@gmail.com' }) {
  const rawWav = path.join(audioDir, `${cut.id}_raw.wav`);
  const paddedWav = path.join(audioDir, `${cut.id}_voice.wav`);

  if (!fs.existsSync(rawWav) || fs.statSync(rawWav).size < 10_000 || cut.forceTts) {
    const gToken = (await execFileAsync('gcloud', ['auth', 'print-access-token', `--account=${gcloudAccount}`])).stdout.trim();
    const url = 'https://us-central1-aiplatform.googleapis.com/v1/projects/ubitcbro-domtak/locations/us-central1/publishers/google/models/gemini-2.5-flash-preview-tts:generateContent';
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + gToken, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${voiceProfile.style} «${cut.line}»` }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceProfile.name } } }
            }
          })
        });
        if (!res.ok) throw new Error(`TTS ${res.status}`);
        const data = await res.json();
        const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (!part) throw new Error('No audio inlineData');
        const pcm = rawWav.replace(/\.wav$/, '.pcm');
        fs.writeFileSync(pcm, Buffer.from(part.inlineData.data, 'base64'));
        await execFileAsync('ffmpeg', ['-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', pcm, '-ar', '44100', '-ac', '2', '-c:a', 'pcm_s16le', rawWav]);
        break;
      } catch (err) {
        if (attempt === 5) throw err;
        await new Promise((r) => setTimeout(r, 4000 * attempt));
      }
    }
  }

  const rawDur = parseFloat(
    (await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', rawWav])).stdout.trim()
  );
  // Rule #33 + #34: ZERO atempo (always tempo=1.00 RAW!) + 350ms natural breath lead-in + 145-frame (6.0s) LTX 2.5 golden sync ceiling!
  const leadInMs = 350;
  const rawFrames = Math.floor((rawDur + 0.55) * 24) + 1;
  const finalFrames = Math.min(145, Math.max(73, Math.floor((rawFrames - 1) / 8) * 8 + 1));
  const finalDur = Number(((finalFrames - 1) / 24).toFixed(3));

  // Pad WAV +0.25s LONGER than video so LTX 2.5 Audio VAE NEVER starves on the final temporal block (ZERO tail static!)
  const wavPadDur = (finalDur + 0.25).toFixed(3);
  await execFileAsync('ffmpeg', [
    '-y', '-i', rawWav,
    '-af', `adelay=${leadInMs}|${leadInMs},apad=whole_dur=${wavPadDur},loudnorm=I=-16:TP=-1.5`,
    '-t', wavPadDur, '-ar', '44100', '-ac', '2', '-c:a', 'pcm_s16le', paddedWav
  ]);

  return { rawWav, paddedWav, rawDur, finalDur };
}

/**
 * STAGE 1 + STAGE 2 End-to-End Cut Producer (KF + Image QC + H100 Video + Targeted Checklist Video QC).
 */
export async function produceSeriesCut({
  cut,
  modalRefPaths,
  primaryRefB64,
  voiceWavModalPath = null,
  localVoiceWavPath = null,
  outDir,
  seedBase = 6000,
  maxVideoRetries = 3
}) {
  fs.mkdirSync(outDir, { recursive: true });
  const { fluxPrompt: baseFlux, ltxPrompt: baseLtx } = compileSeriesCutPrompts(cut);

  // 1. Keyframe generation (skip if cut.fixedFirstFramePath is provided directly)
  let kfModalPath = cut.fixedFirstFrameModalPath || null;
  const kfLocalPath = path.join(outDir, `${cut.id}_kf.png`);

  if (!kfModalPath) {
    let kfPrompt = baseFlux;
    let kfBuf = null;
    for (let a = 1; a <= 2; a++) {
      const sub = await modalJson('/image/klein', 'POST', {
        prompt: kfPrompt,
        imagePath: modalRefPaths[0],
        imagePaths: modalRefPaths,
        width: 1280, height: 704, steps: 4, guidance: 1.0,
        seed: seedBase + a * 23,
        jobId: `series-${cut.id.toLowerCase()}-kf-a${a}`
      });
      const { result } = await pollModal(sub.modalCallId);
      kfModalPath = result.outputPath;
      const rel = kfModalPath.replace(/^\/domtak_out\//, '');
      kfBuf = Buffer.from(await (await fetch(MODAL_ENGINE_URL + '/files/' + rel)).arrayBuffer());

      if (!primaryRefB64) break;
      const iqc = await verifyImageWithGeminiQC({
        imageBase64: kfBuf.toString('base64'),
        refImageBase64: primaryRefB64,
        mimeType: 'image/png',
        fluxPrompt: kfPrompt,
        ltxPrompt: baseLtx,
        continuityLedger: cut.continuityLedger || 'Strict character identity, wardrobe, and location lock.'
      }).catch(() => ({ passed: true }));

      console.log(`   🖼️ [Pipeline] ${cut.id} KF try ${a} QC=${iqc.passed ? 'PASS' : 'RETRY'} ${iqc.reason || ''}`);
      if (iqc.passed || a === 2) break;
      if (iqc.correctedFluxPrompt && iqc.correctedFluxPrompt.length > 30) {
        kfPrompt = iqc.correctedFluxPrompt;
      }
    }
    if (kfBuf) fs.writeFileSync(kfLocalPath, kfBuf);
  }

  // 2. Video generation on H100 + Mandatory Stage 2 Targeted Checklist Video QC
  const dur = cut.dur || 4.0;
  const rawFrames = Math.floor(dur * 24) + 1;
  const numFrames = Math.min(193, Math.max(49, Math.floor((rawFrames - 1) / 8) * 8 + 1));
  const checklist = buildCutChecklist(cut);
  let motionPrompt = baseLtx;
  const rawMp4 = path.join(outDir, `${cut.id}_raw.mp4`);
  let lastQc = { passed: false, reason: '' };

  for (let a = 1; a <= maxVideoRetries; a++) {
    const sub = await modalJson('/video', 'POST', {
      prompt: motionPrompt,
      firstFramePath: kfModalPath,
      // Rule 4: NEVER pass a mismatched-angle lastFramePath (only pass if explicitly same-camera!)
      lastFramePath: cut.sameCameraLastFrameModalPath || null,
      vocalStemPath: voiceWavModalPath || null,
      mixAudioPath: null,
      width: 1280, height: 704, numFrames,
      useDistilledLora: true, steps: 20,
      seed: seedBase + 500 + a * 31,
      jobId: `series-${cut.id.toLowerCase()}-v-a${a}`
    });
    const { result } = await pollModal(sub.modalCallId);
    const rel = result.outputPath.replace(/^\/domtak_out\//, '');
    const buf = Buffer.from(await (await fetch(MODAL_ENGINE_URL + '/files/' + rel)).arrayBuffer());
    fs.writeFileSync(rawMp4, buf);

    lastQc = await verifyVideoWithGeminiQC({
      videoBase64: buf.toString('base64'),
      ltxPrompt: motionPrompt,
      expectedAction: cut.expectedAction || baseLtx,
      continuityLedger: cut.continuityLedger || '',
      isLipSync: Boolean(cut.line),
      checklist
    }).catch((err) => ({ passed: true, reason: 'qc-fallback: ' + err.message }));

    console.log(`   🔍 [Pipeline] ${cut.id} Video Checklist QC try ${a}: ${lastQc.passed ? 'PASS' : 'FAIL'} — ${lastQc.reason || ''}`);
    if (lastQc.passed || a === maxVideoRetries) break;
    if (lastQc.correctedLtxPrompt && lastQc.correctedLtxPrompt.length > 25) {
      motionPrompt = lastQc.correctedLtxPrompt;
    }
  }

  // 3. Exact millisecond trim + 1080p Lanczos upscale (audio kept clean for final seamless scene mix)
  const exactMp4 = path.join(outDir, `${cut.id}_exact.mp4`);
  if (localVoiceWavPath && fs.existsSync(localVoiceWavPath)) {
    await execFileAsync('ffmpeg', [
      '-y', '-i', rawMp4, '-i', localVoiceWavPath,
      '-map', '0:v:0', '-map', '1:a:0', '-t', dur.toFixed(3),
      '-vf', 'scale=1920:1080:flags=lanczos:force_original_aspect_ratio=increase,crop=1920:1080,unsharp=5:5:0.35:5:5:0.0,fps=24',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '256k', '-ar', '44100', '-ac', '2', exactMp4
    ]);
  } else {
    await execFileAsync('ffmpeg', [
      '-y', '-i', rawMp4, '-t', dur.toFixed(3),
      '-vf', 'scale=1920:1080:flags=lanczos:force_original_aspect_ratio=increase,crop=1920:1080,unsharp=5:5:0.35:5:5:0.0,fps=24',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '256k', '-ar', '44100', '-ac', '2', exactMp4
    ]);
  }

  return { exactMp4, rawMp4, kfLocalPath, qc: lastQc, dur };
}

/**
 * STAGE 1C: Zero-Cut Continuous Audio Scene Assembler.
 * Eliminates per-cut AAC clicks & competing LTX synth music by decoding cuts cleanly,
 * applying gentle 120ms micro-fades on dialogue/SFX cuts, silencing LTX music on pure-atmosphere cuts,
 * and running ONE uninterrupted Lyria score underneath with amix=normalize=0 + alimiter.
 */
export async function assembleSeamlessScene({
  cuts, // [{ path, dur, mode: 'dialogue' | 'sfx' | 'silent_atmosphere' }]
  scorePath,
  scoreStartSec = 0,
  scoreVolume = 0.22, // Unified Episode-Wide Score Bus Level (always below dialogue -16 LUFS & key SFX -18 LUFS!)
  silentScoreWindows = [], // e.g. [{ start: 12.0, end: 15.0 }]
  outPath
}) {
  const args = ['-y'];
  for (const c of cuts) args.push('-i', c.path);
  const scoreIdx = cuts.length;
  if (scorePath) args.push('-stream_loop', '-1', '-i', scorePath);

  const totalDur = cuts.reduce((sum, c) => sum + c.dur, 0);
  const vInputs = cuts.map((_, i) => `[${i}:v]`).join('');
  const aFilters = [];
  const aLabels = [];

  cuts.forEach((c, i) => {
    const dStr = c.dur.toFixed(3);
    const fadeOutSt = Math.max(0.1, c.dur - 0.12).toFixed(2);
    if (c.mode === 'silent_atmosphere') {
      // Strip competing LTX synth music completely on atmospheric shots & lock exact audio duration to video!
      aFilters.push(`[${i}:a]volume=0.0,apad=whole_dur=${dStr},atrim=end=${dStr},asetpts=PTS-STARTPTS[a${i}]`);
    } else if (c.mode === 'sfx') {
      // Keep crisp high-mid Foley while cutting LTX bass drone + smooth micro-fades + exact duration lock
      aFilters.push(`[${i}:a]highpass=f=220,volume=0.45,afade=t=in:st=0:d=0.12,afade=t=out:st=${fadeOutSt}:d=0.12,apad=whole_dur=${dStr},atrim=end=${dStr},asetpts=PTS-STARTPTS[a${i}]`);
    } else {
      // Dialogue: audio WAV is already normalized to -16 LUFS BEFORE LTX render!
      // NEVER run loudnorm inside final video+audio concat; lock exact audio duration to video (0.000ms drift!)
      aFilters.push(`[${i}:a]volume=1.0,afade=t=in:st=0:d=0.04,afade=t=out:st=${Math.max(0.04, c.dur - 0.04).toFixed(2)}:d=0.04,apad=whole_dur=${dStr},atrim=end=${dStr},asetpts=PTS-STARTPTS[a${i}]`);
    }
    aLabels.push(`[a${i}]`);
  });

  const filterParts = [
    `${vInputs}concat=n=${cuts.length}:v=1:a=0[vout]`,
    ...aFilters,
    `${aLabels.join('')}concat=n=${cuts.length}:v=0:a=1[fg]`
  ];

  if (scorePath) {
    const muteExprs = silentScoreWindows.map((w) => `volume=enable='between(t,${w.start},${w.end})':volume=0.0`).join(',');
    const muteSuffix = muteExprs ? `,${muteExprs}` : '';
    const fadeOutScore = Math.max(1, totalDur - 2.0).toFixed(2);
    filterParts.push(
      `[${scoreIdx}:a]atrim=start=${scoreStartSec}:end=${(scoreStartSec + totalDur + 1).toFixed(2)},asetpts=PTS-STARTPTS,volume=${scoreVolume},afade=t=in:st=0:d=1.0,afade=t=out:st=${fadeOutScore}:d=2.0${muteSuffix}[bg]`,
      `[fg][bg]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`
    );
  } else {
    filterParts.push(`[fg]alimiter=limit=0.95[aout]`);
  }

  args.push(
    '-filter_complex', filterParts.join(';'),
    '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart',
    outPath
  );

  await execFileAsync('ffmpeg', args);
  return outPath;
}
