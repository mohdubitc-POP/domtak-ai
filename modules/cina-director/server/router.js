import {
  attachCinaAudioStems,
  generateAutoDirectorBlueprint,
  generateCinaStoryboardFrames,
  getAutoDirectorBatch,
  getAutoDirectorPack,
  ingestAutoDirectorPack,
  listAutoDirectorHistory,
  regenerateSingleCinaFrame,
  startAutoDirectorBatch
} from '../../../server/src/autoDirectorBatch.js';
import {
  deleteCinaAudioAsset,
  generateCinaScore,
  generateCinaSfx,
  listCinaAudioAssets,
  saveUploadedCinaAudioAsset,
  updateCinaAudioAsset
} from '../../../server/src/cinaAudioEngine.js';
import {
  buildWorkspaceSnapshot,
  clearCinaChatMessages,
  listCinaChatMessages,
  runCinaAgentTurn,
  synthesizeCinaSpeech
} from '../../../server/src/cinaAgent.js';
import {
  chatWithCinaDirector,
  transcribeVoiceBrief,
  verifyVideoWithGeminiQC
} from '../../../server/src/vertexBrain.js';

/**
 * Portable Express Router Factory for "CINA Director v2" (سينا دايركتور — المخرج سينا).
 * Drop this module into ANY Express app with:
 *   app.use('/api/cina-director', createCinaDirectorRouter({ express, multer, uploadsDir, customRulesPath, ... }));
 */
export function createCinaDirectorRouter({
  express,
  multer,
  uploadsDir,
  customRulesPath = '',
  getAuthUser = () => null,
  getWalletSummary = null,
  getSettingsMap = () => ({}),
  chargeCredits = null,
  refundCredits = null
} = {}) {
  if (!express || !multer) {
    throw new Error('createCinaDirectorRouter requires { express, multer } from the host app.');
  }
  const router = express.Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 150 * 1024 * 1024, files: 30 }
  });

  router.get('/access', (req, res) => {
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const cfg = getSettingsMap ? getSettingsMap() : {};
    const requirePro = Number(cfg.auto_director_require_pro ?? 0) === 1;
    const requireChatSub = Number(cfg.cina_chat_require_pro ?? 0) === 1;
    const wallet = getWalletSummary ? getWalletSummary(uid) : null;
    const tier = wallet?.tier || 'starter';
    const isPaidTier = tier === 'creator' || tier === 'studio_pro';
    const allowed = !requirePro || isPaidTier;
    const voiceChatAllowed = !requireChatSub || isPaidTier;
    const batchCostCredits = wallet?.pricing?.auto_director_batch?.credits ?? 150;
    res.json({
      ok: true,
      version: '3.1',
      moduleName: 'CINA Director',
      moduleNameAr: 'سينا دايركتور — المخرج سينا',
      features: {
        identityLockKontext: true,
        perShotAudioSyncWav: true,
        firstAndLastFrame: true,
        persistentDbHistory: true,
        voiceFirstDirectorChat: true,
        postRenderVideoCritic: true,
        customDomainRules: Boolean(customRulesPath)
      },
      allowed,
      voiceChatAllowed,
      requirePro,
      requireChatSub,
      currentTier: tier,
      balanceCredits: wallet?.balanceCredits ?? 0,
      batchCostCredits
    });
  });

  /**
   * Multilingual Voice-to-Text Transcription across ALL Arabic dialects + English.
   */
  router.post('/transcribe', upload.single('audio'), async (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const cfg = getSettingsMap ? getSettingsMap() : {};
      const requireChatSub = Number(cfg.cina_chat_require_pro ?? 0) === 1;
      if (requireChatSub && getWalletSummary) {
        const w = getWalletSummary(uid);
        if (w.tier !== 'creator' && w.tier !== 'studio_pro') {
          return res.status(403).json({ error: 'CINA Voice Director requires an active Creator Pro or Studio subscription.', upgradeRequired: true });
        }
      }
      if (!req.file?.buffer) {
        return res.status(400).json({ error: 'Audio recording file is required.' });
      }
      const result = await transcribeVoiceBrief({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype || 'audio/webm'
      });
      res.json({ ok: true, ...result, text: result?.transcript || result?.text || '' });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Voice transcription failed' });
    }
  });

  /**
   * VIP Conversational CINA Director Chat (Voice-First + Text) — creates/edits scripts, wardrobes & single shots live!
   */
  router.post('/chat', async (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const cfg = getSettingsMap ? getSettingsMap() : {};
      const requireChatSub = Number(cfg.cina_chat_require_pro ?? 0) === 1;
      if (requireChatSub && getWalletSummary) {
        const w = getWalletSummary(uid);
        if (w.tier !== 'creator' && w.tier !== 'studio_pro') {
          return res.status(403).json({ error: 'CINA Conversational Director requires an active Creator Pro or Studio subscription.', upgradeRequired: true });
        }
      }
      const {
        packId = null,
        message = '',
        history = [],
        currentBlueprint = null,
        format = 'music_video',
        aspectRatio = '16:9'
      } = req.body || {};
      if (!String(message || '').trim()) {
        return res.status(400).json({ error: 'Message text is required.' });
      }
      const pack = packId ? getAutoDirectorPack(packId) : null;
      const result = await chatWithCinaDirector({
        message,
        history,
        currentBlueprint,
        assets: pack?.assets || [],
        format,
        aspectRatio
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'CINA Director chat failed' });
    }
  });

  /**
   * Post-Render Video Logic & Physics Critic (Gemini 3.8 Flash Video Vision).
   */
  router.post('/verify-video', upload.single('video'), async (req, res) => {
    try {
      let videoBase64 = req.body?.videoBase64 || '';
      if (!videoBase64 && req.file?.buffer) {
        videoBase64 = req.file.buffer.toString('base64');
      }
      if (!videoBase64) return res.status(400).json({ error: 'video file or videoBase64 is required.' });
      const qc = await verifyVideoWithGeminiQC({
        videoBase64,
        mimeType: req.file?.mimetype || 'video/mp4',
        ltxPrompt: req.body?.ltxPrompt || '',
        isLipSync: String(req.body?.isLipSync) === 'true'
      });
      res.json({ ok: true, qc });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Video logic QC failed' });
    }
  });

  router.get('/history', (req, res) => {
    const uid = getAuthUser(req)?.id || null;
    const history = listAutoDirectorHistory(uid, 12);
    res.json({ ok: true, ...history });
  });

  router.get('/pack/:packId', (req, res) => {
    const pack = getAutoDirectorPack(req.params.packId);
    if (!pack) return res.status(404).json({ error: 'Pack not found' });
    res.json({
      ok: true,
      packId: pack.packId,
      assets: (pack.assets || []).map(({ tag, filename, publicUrl }) => ({ tag, filename, publicUrl })),
      audioAsset: pack.audioAsset || null,
      promptsText: pack.promptsText || ''
    });
  });

  // ===== CINA Cinema Audio Studio (Film/Series/Scene Soundtrack + Foley SFX) =====
  router.get('/audio-assets', (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const projectId = req.query?.projectId ? String(req.query.projectId) : null;
      const assetType = req.query?.assetType ? String(req.query.assetType) : null;
      const items = listCinaAudioAssets({ userId: uid, projectId, assetType });
      res.json({ ok: true, items });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to list audio assets' });
    }
  });

  router.post('/generate-score', async (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const {
        projectId = null,
        scope = 'project',
        shotNumber = null,
        title = '',
        prompt = '',
        mood = 'Cinematic Drama',
        bpm = 86,
        instruments = [],
        durationSec = 30
      } = req.body || {};
      const asset = await generateCinaScore({
        userId: uid,
        projectId,
        scope,
        shotNumber,
        title,
        prompt,
        mood,
        bpm,
        instruments,
        durationSec,
        uploadsDir
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'تعذّر توليد الموسيقى التصويرية' });
    }
  });

  router.post('/generate-sfx', async (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const {
        projectId = null,
        shotNumber = null,
        title = '',
        prompt = '',
        durationSec = 4,
        startOffsetSec = 0,
        volume = 0.85
      } = req.body || {};
      const asset = await generateCinaSfx({
        userId: uid,
        projectId,
        shotNumber,
        title,
        prompt,
        durationSec,
        startOffsetSec,
        volume,
        uploadsDir
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'تعذّر توليد المؤثر الصوتي' });
    }
  });

  router.post('/audio-assets/upload', upload.single('audio'), (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const asset = saveUploadedCinaAudioAsset({
        userId: uid,
        projectId: req.body?.projectId || null,
        assetType: req.body?.assetType === 'score' ? 'score' : 'sfx',
        scope: req.body?.scope === 'project' ? 'project' : 'scene',
        shotNumber: req.body?.shotNumber ?? null,
        title: req.body?.title || '',
        startOffsetSec: Number(req.body?.startOffsetSec || 0),
        volume: Number(req.body?.volume || (req.body?.assetType === 'score' ? 0.45 : 0.85)),
        file: req.file,
        uploadsDir
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'تعذّر رفع الملف الصوتي' });
    }
  });

  router.patch('/audio-assets/:id', (req, res) => {
    try {
      const updated = updateCinaAudioAsset(req.params.id, req.body || {});
      if (!updated) return res.status(404).json({ error: 'Audio asset not found' });
      res.json({ ok: true, asset: updated });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to update audio asset' });
    }
  });

  router.delete('/audio-assets/:id', (req, res) => {
    try {
      const ok = deleteCinaAudioAsset(req.params.id);
      if (!ok) return res.status(404).json({ error: 'Audio asset not found' });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to delete audio asset' });
    }
  });

  // ===== Unified CINA Conversational Workspace (Voice + Text + Autonomous Tool Execution) =====
  router.get('/agent/state', (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const projectId = req.query?.projectId ? String(req.query.projectId) : null;
      const artistId = req.query?.artistId ? String(req.query.artistId) : null;
      const workspace = buildWorkspaceSnapshot({ userId: uid, projectId, artistId });
      const messages = listCinaChatMessages({ userId: uid, projectId: workspace.activeProject?.id || projectId, limit: 60 });
      res.json({ ok: true, workspace, messages });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load CINA chat state' });
    }
  });

  router.post('/agent/chat', async (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const {
        projectId = null,
        message = '',
        voiceReply = true,
        asyncVoice = false,
        screenContext = 'director',
        activeSongDraft = null,
        scriptSheetText = ''
      } = req.body || {};
      const result = await runCinaAgentTurn({
        userId: uid,
        projectId,
        message,
        voiceReply: Boolean(voiceReply),
        asyncVoice: Boolean(asyncVoice),
        screenContext,
        activeSongDraft,
        scriptSheetText,
        uploadsDir
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'تعذّر التواصل مع سينا حالياً' });
    }
  });

  // Upload a Director Script Sheet (الورقة الإخراجية: .pdf / .docx / .zip / .txt / .md / .csv / .json)
  // Extracts BOTH full Arabic/English text AND embedded reference images (saved to studio_visual_assets; ZERO pixels sent to Gemini!).
  router.post('/agent/upload-script', upload.single('script'), async (req, res) => {
    try {
      if (!req.file?.buffer) return res.status(400).json({ error: 'يرجى اختيار ملف الورقة الإخراجية.' });
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const orig = String(req.file.originalname || 'script.txt');
      const ext = orig.toLowerCase().split('.').pop() || 'txt';
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const osMod = await import('os');
      const cpMod = await import('child_process');
      const { v4: uuidv4 } = await import('uuid');
      const { db } = await import('../../../server/src/db.js');

      const refsDir = pathMod.join(uploadsDir, 'studio-refs');
      fsMod.mkdirSync(refsDir, { recursive: true });
      const extractedImages = [];
      let extractedText = '';

      const registerExtractedImage = (imgBuf, imgExt, idx) => {
        if (!imgBuf || imgBuf.length < 1024) return;
        const cleanExt = ['png', 'jpg', 'jpeg', 'webp'].includes(String(imgExt).toLowerCase()) ? String(imgExt).toLowerCase() : 'png';
        const id = `vis-${uuidv4().slice(0, 8)}`;
        const fname = `${id}.${cleanExt}`;
        fsMod.writeFileSync(pathMod.join(refsDir, fname), imgBuf);
        const imageUrl = `/uploads/studio-refs/${fname}`;
        const title = `${pathMod.basename(orig, pathMod.extname(orig))} — مرجع #${idx}`;
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 30 * 86400 * 1000).toISOString();
        db.prepare(
          `INSERT INTO studio_visual_assets (id, owner_user_id, title, image_url, aspect_ratio, prompt, text_overlay_json, pinned, expires_at, created_at)
           VALUES (?, ?, ?, ?, '16:9', 'extracted_from_director_sheet', NULL, 1, ?, ?)`
        ).run(id, String(uid), title, imageUrl, expiresAt, now.toISOString());
        extractedImages.push({ id, title, imageUrl, tag: `@ref_${idx}` });
      };

      if (ext === 'pdf') {
        const tmpPdf = pathMod.join(osMod.tmpdir(), `cina-sheet-${Date.now()}.pdf`);
        const tmpImgDir = pathMod.join(osMod.tmpdir(), `cina-pdf-imgs-${Date.now()}`);
        fsMod.writeFileSync(tmpPdf, req.file.buffer);
        fsMod.mkdirSync(tmpImgDir, { recursive: true });
        try {
          let usedPoppler = false;
          try {
            // Fast 6MB poppler-utils path (Cloud Run production & Linux)
            extractedText = cpMod.execFileSync('pdftotext', ['-layout', tmpPdf, '-'], {
              encoding: 'utf8',
              maxBuffer: 10 * 1024 * 1024
            }).trim();
            cpMod.execFileSync('pdfimages', ['-png', tmpPdf, pathMod.join(tmpImgDir, 'img')], { stdio: 'ignore' });
            const popImgs = fsMod.readdirSync(tmpImgDir).filter((f) => /\.(png|jpe?g|ppm)$/i.test(f)).sort().slice(0, 12);
            popImgs.forEach((f, i) => {
              const p = pathMod.join(tmpImgDir, f);
              if (fsMod.existsSync(p)) registerExtractedImage(fsMod.readFileSync(p), pathMod.extname(f).slice(1) || 'png', i + 1);
            });
            usedPoppler = true;
          } catch {
            usedPoppler = false;
          }

          if (!usedPoppler) {
            // Fallback: PyMuPDF (`fitz`) on macOS local dev
            const pyCode = `
import sys, os, json, fitz
doc = fitz.open(sys.argv[1])
out_dir = sys.argv[2]
texts = []
imgs = []
seen = set()
for pno, page in enumerate(doc):
  t = page.get_text("text") or ""
  if t.strip():
    texts.append(f"--- Page {pno+1} ---\\n" + t.strip())
  for info in page.get_images(full=True):
    xref = info[0]
    if xref in seen or len(imgs) >= 12:
      continue
    seen.add(xref)
    try:
      base = doc.extract_image(xref)
      b = base.get("image")
      e = base.get("ext", "png")
      if b and len(b) > 2048:
        fn = os.path.join(out_dir, f"img_{len(imgs)+1}.{e}")
        with open(fn, "wb") as f:
          f.write(b)
        imgs.append({"path": fn, "ext": e})
    except Exception:
      pass
print(json.dumps({"text": "\\n\\n".join(texts), "images": imgs}, ensure_ascii=False))
`;
            const rawOut = cpMod.execFileSync('python3', ['-c', pyCode, tmpPdf, tmpImgDir], {
              encoding: 'utf8',
              maxBuffer: 10 * 1024 * 1024
            });
            const parsed = JSON.parse(rawOut);
            extractedText = String(parsed.text || '').trim();
            (parsed.images || []).forEach((im, i) => {
              if (fsMod.existsSync(im.path)) {
                registerExtractedImage(fsMod.readFileSync(im.path), im.ext, i + 1);
              }
            });
          }
        } finally {
          try { fsMod.unlinkSync(tmpPdf); } catch {}
          try { fsMod.rmSync(tmpImgDir, { recursive: true, force: true }); } catch {}
        }
      } else if (ext === 'docx') {
        const tmpDocx = pathMod.join(osMod.tmpdir(), `cina-script-${Date.now()}.docx`);
        const tmpDir = pathMod.join(osMod.tmpdir(), `cina-docx-${Date.now()}`);
        fsMod.writeFileSync(tmpDocx, req.file.buffer);
        fsMod.mkdirSync(tmpDir, { recursive: true });
        try {
          cpMod.execFileSync('unzip', ['-o', tmpDocx, '-d', tmpDir], { stdio: 'ignore' });
          const docXmlPath = pathMod.join(tmpDir, 'word', 'document.xml');
          if (fsMod.existsSync(docXmlPath)) {
            const xml = fsMod.readFileSync(docXmlPath, 'utf8');
            extractedText = xml.replace(/<w:p[^>]*>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n').trim();
          }
          const mediaDir = pathMod.join(tmpDir, 'word', 'media');
          if (fsMod.existsSync(mediaDir)) {
            const files = fsMod.readdirSync(mediaDir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).slice(0, 12);
            files.forEach((f, i) => {
              registerExtractedImage(fsMod.readFileSync(pathMod.join(mediaDir, f)), pathMod.extname(f).slice(1), i + 1);
            });
          }
        } finally {
          try { fsMod.unlinkSync(tmpDocx); } catch {}
          try { fsMod.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        }
      } else if (ext === 'zip') {
        const tmpZip = pathMod.join(osMod.tmpdir(), `cina-pack-${Date.now()}.zip`);
        const tmpDir = pathMod.join(osMod.tmpdir(), `cina-zip-${Date.now()}`);
        fsMod.writeFileSync(tmpZip, req.file.buffer);
        fsMod.mkdirSync(tmpDir, { recursive: true });
        try {
          cpMod.execFileSync('unzip', ['-o', tmpZip, '-d', tmpDir], { stdio: 'ignore' });
          const textParts = [];
          let imgIdx = 0;
          const walk = (d) => {
            for (const ent of fsMod.readdirSync(d, { withFileTypes: true })) {
              if (ent.name.startsWith('.') || ent.name === '__MACOSX') continue;
              const fp = pathMod.join(d, ent.name);
              if (ent.isDirectory()) walk(fp);
              else if (/\.(txt|md|json|csv)$/i.test(ent.name)) {
                textParts.push(`--- ${ent.name} ---\n${fsMod.readFileSync(fp, 'utf8')}`);
              } else if (/\.(png|jpe?g|webp)$/i.test(ent.name) && imgIdx < 12) {
                imgIdx += 1;
                registerExtractedImage(fsMod.readFileSync(fp), pathMod.extname(ent.name).slice(1), imgIdx);
              }
            }
          };
          walk(tmpDir);
          extractedText = textParts.join('\n\n').trim();
        } finally {
          try { fsMod.unlinkSync(tmpZip); } catch {}
          try { fsMod.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        }
      } else {
        extractedText = req.file.buffer.toString('utf8').trim();
      }

      if (!extractedText && extractedImages.length === 0) {
        return res.status(400).json({ error: 'تعذّر قراءة النص أو الصور من الملف. استخدم PDF أو DOCX أو ZIP أو TXT.' });
      }
      res.json({
        ok: true,
        filename: orig,
        text: extractedText.slice(0, 15000),
        extractedImages
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'تعذّر قراءة الورقة الإخراجية' });
    }
  });

  router.delete('/agent/messages', (req, res) => {
    try {
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const projectId = req.query?.projectId ? String(req.query.projectId) : null;
      clearCinaChatMessages({ userId: uid, projectId });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to clear chat history' });
    }
  });

  router.post('/tts', async (req, res) => {
    try {
      const { text = '', voiceName = 'Charon' } = req.body || {};
      const voiceUrl = await synthesizeCinaSpeech({ text, uploadsDir, voiceName });
      res.json({ ok: true, voiceUrl });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'TTS synthesis failed' });
    }
  });

  router.post('/ingest', upload.array('files', 30), async (req, res) => {
    try {
      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({ error: 'Upload a .zip pack or one or more reference images.' });
      }
      const uid = getAuthUser(req)?.id || 'demo-creator';
      const pack = await ingestAutoDirectorPack({ files, uploadsDir, userId: uid });
      res.status(201).json({ ok: true, ...pack });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to ingest CINA Director pack' });
    }
  });

  // Upload split Vocals (for ultra-accurate lip-sync) + Instrumental (for final HD video master)
  router.post(
    '/ingest-stems',
    upload.fields([
      { name: 'vocals', maxCount: 1 },
      { name: 'instrumental', maxCount: 1 }
    ]),
    async (req, res) => {
      try {
        const uid = getAuthUser(req)?.id || 'demo-creator';
        const files = req.files || {};
        const vocalsFile = files.vocals?.[0] || null;
        const instrumentalFile = files.instrumental?.[0] || null;
        if (!vocalsFile && !instrumentalFile) {
          return res.status(400).json({ error: 'يرجى اختيار ملف الغناء أو الموسيقى.' });
        }
        const result = await attachCinaAudioStems({
          packId: req.body?.packId || null,
          vocalsFile,
          instrumentalFile,
          uploadsDir,
          userId: uid
        });
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(500).json({ error: err?.message || 'Failed to ingest split stems' });
      }
    }
  );

  router.post('/blueprint', async (req, res) => {
    try {
      const {
        packId,
        brief = '',
        format = 'music_video',
        aspectRatio = '16:9',
        promptsText = '',
        customRulesText = '',
        characterArtistId = null
      } = req.body || {};
      const blueprint = await generateAutoDirectorBlueprint({
        packId,
        brief,
        format,
        aspectRatio,
        promptsText,
        customRulesPath,
        customRulesText,
        characterArtistId
      });
      res.json({ ok: true, blueprint });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'CINA Director blueprint planning failed' });
    }
  });

  router.post('/preview-frames', async (req, res) => {
    try {
      const { packId, shots = [], continuityLedger = '', aspectRatio = '16:9', characterArtistId = null } = req.body || {};
      if (!Array.isArray(shots) || shots.length === 0) {
        return res.status(400).json({ error: 'shots array is required to generate storyboard preview frames.' });
      }
      const preview = await generateCinaStoryboardFrames({ packId, shots, continuityLedger, aspectRatio, characterArtistId });
      res.json({ ok: true, ...preview });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to generate storyboard preview frames' });
    }
  });

  router.post('/regenerate-frame', async (req, res) => {
    try {
      const { packId, shot, prevShotModalImagePath = null, continuityLedger = '', aspectRatio = '16:9', characterArtistId = null } = req.body || {};
      if (!shot) return res.status(400).json({ error: 'shot is required' });
      const updated = await regenerateSingleCinaFrame({ packId, shot, prevShotModalImagePath, continuityLedger, aspectRatio, characterArtistId });
      res.json({ ok: true, shot: updated });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to regenerate shot frame' });
    }
  });

  router.post('/render-batch', (req, res) => {
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const {
      packId,
      projectId = null,
      titleAr = '',
      titleEn = '',
      format = 'music_video',
      shots = [],
      aspectRatio = '16:9',
      characterArtistId = null,
      scoreAudioId = null
    } = req.body || {};
    if (!Array.isArray(shots) || shots.length === 0) {
      return res.status(400).json({ error: 'At least one shot is required to start CINA batch rendering.' });
    }

    const cfg = getSettingsMap ? getSettingsMap() : {};
    const requirePro = Number(cfg.auto_director_require_pro ?? 0) === 1;
    if (requirePro && getWalletSummary) {
      const w = getWalletSummary(uid);
      if (w.tier !== 'creator' && w.tier !== 'studio_pro') {
        return res.status(403).json({
          error: 'CINA Director requires a Creator Pro or Studio Label pack.',
          upgradeRequired: true
        });
      }
    }

    let billing = null;
    if (chargeCredits) {
      try {
        billing = chargeCredits({
          userId: uid,
          actionType: 'auto_director_batch',
          note: `CINA Director Batch (${shots.length} shots)`
        });
      } catch (billErr) {
        return res.status(billErr?.statusCode || 402).json({
          error: billErr?.message || 'Insufficient credits',
          requiredCredits: billErr?.requiredCredits,
          balanceCredits: billErr?.balanceCredits
        });
      }
    }

    const batch = startAutoDirectorBatch({
      packId,
      projectId,
      userId: uid,
      titleAr,
      titleEn,
      format,
      shots,
      aspectRatio,
      characterArtistId,
      scoreAudioId,
      uploadsDir,
      onBatchFailed: () => {
        if (billing && refundCredits) {
          refundCredits({ userId: uid, credits: billing.chargedCredits, reason: 'CINA Director batch failed — auto refund' });
        }
      }
    });

    res.status(201).json({ ok: true, batch, billing });
  });

  const handleGetBatch = (req, res) => {
    const batch = getAutoDirectorBatch(req.params.batchId);
    if (!batch) return res.status(404).json({ error: 'CINA Director batch not found' });
    res.json({ ok: true, batch });
  };
  router.get('/batches/:batchId', handleGetBatch);
  router.get('/batch/:batchId', handleGetBatch);

  router.delete('/batches/:batchId', async (req, res) => {
    try {
      const { db } = await import('../../../server/src/db.js');
      const id = String(req.params.batchId || '');
      db.prepare('DELETE FROM cina_batches WHERE id = ?').run(id);
      res.json({ ok: true, deletedId: id });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to delete batch' });
    }
  });

  return router;
}
