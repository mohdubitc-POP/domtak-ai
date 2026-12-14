import {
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
      res.json({ ok: true, ...result });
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

  router.post('/blueprint', async (req, res) => {
    try {
      const {
        packId,
        brief = '',
        format = 'music_video',
        aspectRatio = '16:9',
        promptsText = '',
        customRulesText = ''
      } = req.body || {};
      const blueprint = await generateAutoDirectorBlueprint({
        packId,
        brief,
        format,
        aspectRatio,
        promptsText,
        customRulesPath,
        customRulesText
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
      titleAr = '',
      titleEn = '',
      format = 'music_video',
      shots = [],
      aspectRatio = '16:9',
      characterArtistId = null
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
      userId: uid,
      titleAr,
      titleEn,
      format,
      shots,
      aspectRatio,
      characterArtistId,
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

  return router;
}
