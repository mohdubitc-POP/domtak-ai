/**
 * DomTak.ai Media Engine Client & Prompt Director
 * Connects DomTak API server -> independent Modal app (`domtak-media-engine`)
 * for Series, Short Films, Comedy Sketches, Documentaries, Taks, and Live Stage.
 */

const STAGE_LOCK_BLOCKS = {
  arena_neon:
    'polished black reflective concert stage floor, volumetric violet and cyan spotlights cutting through light atmospheric stage haze, massive curved LED backdrop displaying glowing abstract soundwaves and subtle DOMTAK branding, warm rim light on stage trusses, dark cheering crowd silhouettes in foreground',
  arabian_desert:
    'open-air luxury desert concert stage under a starry Arabian night sky, warm amber and deep gold uplighting illuminating carved sandstone arches and lantern-lit sand dunes, subtle rising incense haze, intimate crowd silhouettes',
  rooftop_skyline:
    'elevated modern rooftop concert deck overlooking a glowing night city skyline with soft bokeh skyscrapers, crisp white and electric blue LED light bars, sleek dark stage platform, gentle night breeze',
  cinema_studio:
    'cinematic film set with dramatic key lighting, soft volumetric haze, shallow depth of field, natural color grading, authentic film grain'
};

export function compileDomTakPrompts({
  idea = '',
  triggerWord = 'the artist',
  outfit = 'a tailored matte-black jacket with subtle silver accents',
  stagePreset = 'arena_neon',
  mode = 'singer_walk',
  instrumentRole = 'Arabic oud player'
}) {
  const stageLock = STAGE_LOCK_BLOCKS[stagePreset] || STAGE_LOCK_BLOCKS.arena_neon;
  const cleanIdea = String(idea || '').trim();

  const fluxStagePrompt = `Wide establishing photograph shot on ARRI Alexa 35 with a 24mm anamorphic lens. ${stageLock}.${
    cleanIdea ? ` ${cleanIdea}.` : ''
  } Natural film grain, realistic lighting physics, sharp focus.`;

  const fluxSingerPrompt = `Medium close-up photograph shot on 50mm f/1.8 lens. ${triggerWord}, wearing ${outfit}, standing at center frame holding a wireless microphone, charismatic natural expression. Environment: ${stageLock}. Natural skin texture, realistic rim light on hair and shoulders.`;

  let ltxPrompt = '';
  if (mode === 'band_loop') {
    ltxPrompt = `A locked-off tripod medium shot captures the ${instrumentRole} performing steadily on stage. Their hands move in a smooth, rhythmic, repeating playing motion while their head nods gently to the beat. In the background, ${stageLock} shimmers subtly with soft light beams through haze, with zero sudden camera movement or drastic posture shifts, returning seamlessly to the starting pose.`;
  } else if (mode === 'crowd_talk') {
    ltxPrompt = `A gentle dolly-in medium close-up captures ${triggerWord}, wearing ${outfit}, walking calmly to center stage and pausing with a warm, genuine smile toward the crowd. They lower the microphone briefly to acknowledge the cheering audience, then raise it smoothly to speak directly to fans with natural head nods and expressive eyebrows. Behind them, ${stageLock} glows softly with ambient light.`;
  } else {
    ltxPrompt = `A smooth handheld medium tracking shot follows ${triggerWord}, wearing ${outfit}, as they perform expressively.${
      cleanIdea ? ` ${cleanIdea}.` : ''
    } Moving with slow, natural steps while keeping eye contact and natural gestures, their lips, jaw, and facial expressions move in authentic sync. Behind them, ${stageLock} shifts gently with sweeping light beams and subtle rising haze. Consistent facial likeness throughout.`;
  }

  return {
    stagePreset,
    stageLock,
    fluxStagePrompt,
    fluxSingerPrompt,
    ltxPrompt
  };
}

export function getMediaEngineStatus() {
  const engineUrl = process.env.DOMTAK_MODAL_ENGINE_URL?.replace(/\/+$/, '') || null;
  return {
    appName: 'domtak-media-engine',
    configured: Boolean(engineUrl),
    engineUrl,
    readOnlyWeightVolumes: ['boostati-ltx', 'blinkband-images-cache', 'postati-demucs-cache'],
    dedicatedOutputVolume: 'domtak-engine-out'
  };
}

export async function dispatchToModalEngine(endpointPath, payload) {
  const engineUrl = process.env.DOMTAK_MODAL_ENGINE_URL?.replace(/\/+$/, '');
  if (!engineUrl) {
    return {
      dispatched: false,
      status: 'queued_awaiting_modal_deploy',
      note: 'Set DOMTAK_MODAL_ENGINE_URL after approving `modal deploy modal/domtak_media_engine.py`.'
    };
  }

  const headers = { 'Content-Type': 'application/json' };
  if (process.env.DOMTAK_ENGINE_SECRET) {
    headers.Authorization = `Bearer ${process.env.DOMTAK_ENGINE_SECRET}`;
  }

  const res = await fetch(`${engineUrl}${endpointPath}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || `Modal engine error (${res.status})`);
  }
  return { dispatched: true, status: data.status || 'queued', modalCallId: data.modalCallId || null, data };
}
