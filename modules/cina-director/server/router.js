import {
  generateAutoDirectorBlueprint,
  getAutoDirectorBatch,
  ingestAutoDirectorPack,
  listAutoDirectorHistory,
  startAutoDirectorBatch
} from '../../../server/src/autoDirectorBatch.js';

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
    const wallet = getWalletSummary ? getWalletSummary(uid) : null;
    const tier = wallet?.tier || 'starter';
    const allowed = !requirePro || tier === 'creator' || tier === 'studio_pro';
    const batchCostCredits = wallet?.pricing?.auto_director_batch?.credits ?? 150;
    res.json({
      ok: true,
      version: '2.0',
      moduleName: 'CINA Director',
      moduleNameAr: 'سينا دايركتور — المخرج سينا',
      features: {
        identityLockKontext: true,
        perShotAudioSyncWav: true,
        firstAndLastFrame: true,
        persistentDbHistory: true,
        customDomainRules: Boolean(customRulesPath)
      },
      allowed,
      requirePro,
      currentTier: tier,
      balanceCredits: wallet?.balanceCredits ?? 0,
      batchCostCredits
    });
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

  router.post('/render-batch', (req, res) => {
    const uid = getAuthUser(req)?.id || 'demo-creator';
    const {
      packId,
      titleAr = '',
      titleEn = '',
      format = 'music_video',
      shots = [],
      aspectRatio = '16:9'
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
