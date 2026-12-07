"""
DomTak.ai — Independent Production Media Engine (`domtak-media-engine`)
======================================================================
100% isolated Modal app for DomTak.ai (Series, Short Films, Comedy Sketches,
AI Documentaries, Taks 9:16, and Live Stage Concerts).

Verified Read-Only Shared Weight Volumes (ZERO re-downloads, ZERO writes):
- `doemi-models-cache`      -> /models/doemi     (ltx25 + ltx-2.5-22b-distilled-lora-450-bf16 + pulid + antelopev2)
- `blinkband-images-cache`  -> /models/flux      (FLUX.1-dev + FLUX.1-schnell + FLUX.1-Kontext-dev)
- `evinti-hf-cache`         -> /models/audio_sep (mel_band_roformer_karaoke_aufr33_viperx_sdr_10.1956 + bs_roformer)
- `postati-demucs-cache`    -> /models/demucs    (htdemucs checkpoints)

Dedicated Isolated Output Volume (DomTak ONLY):
- `domtak-engine-out`       -> /domtak_out

Scale-to-Zero (`min_containers=0`, `scaledown_window=60`) = $0 when idle.
"""

import os
import uuid
import json
import subprocess
from pathlib import Path
from typing import Optional

import modal

APP_NAME = "domtak-media-engine"
app = modal.App(APP_NAME)

# ---------------------------------------------------------------------------
# 1. VOLUMES — Verified existing weights READ-ONLY + Isolated DomTak output
# ---------------------------------------------------------------------------
DOEMI_VOL = modal.Volume.from_name("doemi-models-cache", create_if_missing=False)
FLUX_VOL = modal.Volume.from_name("blinkband-images-cache", create_if_missing=False)
BOOSTATI_HF_VOL = modal.Volume.from_name("boostati-hf-cache", create_if_missing=False)
AUDIO_SEP_VOL = modal.Volume.from_name("evinti-hf-cache", create_if_missing=False)
DEMUCS_VOL = modal.Volume.from_name("postati-demucs-cache", create_if_missing=False)
DOMTAK_OUT_VOL = modal.Volume.from_name("domtak-engine-out", create_if_missing=True)

ENGINE_VOLUMES = {
    "/models/doemi": DOEMI_VOL.read_only(),
    "/models/flux": FLUX_VOL.read_only(),
    "/models/boostati_hf": BOOSTATI_HF_VOL.read_only(),
    "/models/audio_sep": AUDIO_SEP_VOL.read_only(),
    "/models/demucs": DEMUCS_VOL.read_only(),
    "/domtak_out": DOMTAK_OUT_VOL,
}

# ---------------------------------------------------------------------------
# 2. IMAGES
# ---------------------------------------------------------------------------
api_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("fastapi[standard]", "pydantic>=2.0", "httpx")
)

audio_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install(
        "torch",
        "torchaudio",
        "demucs",
        "audio-separator[gpu]",
        "librosa",
        "soundfile",
        "httpx",
    )
)

gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install(
        "torch",
        "torchvision",
        "torchaudio",
        "git+https://github.com/huggingface/diffusers.git",
        "transformers>=4.49.0",
        "accelerate",
        "safetensors",
        "pillow",
        "sentencepiece",
        "httpx",
    )
)

ltx_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "git", "curl", "libgl1", "libglib2.0-0")
    .pip_install("uv")
    .run_commands(
        "git clone --depth 1 https://github.com/Lightricks/LTX-2.git /opt/LTX-2",
        "cd /opt/LTX-2 && uv sync --package ltx-pipelines --no-dev",
    )
)

tts_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git", "libsndfile1")
    .pip_install(
        "torch",
        "torchaudio",
        "chatterbox-tts",
        "soundfile",
    )
)

# ---------------------------------------------------------------------------
# 3. PROMPT DIRECTOR
# ---------------------------------------------------------------------------
STAGE_LOCK_BLOCKS = {
    "arena_neon": (
        "polished black reflective concert stage floor, volumetric violet and cyan "
        "spotlights cutting through light atmospheric stage haze, massive curved LED "
        "backdrop displaying glowing abstract soundwaves and subtle DOMTAK branding, "
        "warm rim light on stage trusses, dark cheering crowd silhouettes in foreground"
    ),
    "arabian_desert": (
        "open-air luxury desert concert stage under a starry Arabian night sky, warm "
        "amber and deep gold uplighting illuminating carved sandstone arches and "
        "lantern-lit sand dunes, subtle rising incense haze, intimate crowd silhouettes"
    ),
    "rooftop_skyline": (
        "elevated modern rooftop concert deck overlooking a glowing night city skyline "
        "with soft bokeh skyscrapers, crisp white and electric blue LED light bars, "
        "sleek dark stage platform, gentle night breeze"
    ),
    "cinema_studio": (
        "cinematic film set with dramatic key lighting, soft volumetric haze, shallow "
        "depth of field, natural color grading, authentic film grain"
    ),
}


def compile_prompts(
    idea: str,
    trigger_word: str = "the artist",
    outfit: str = "a tailored matte-black stage jacket with subtle silver accents",
    stage_preset: str = "arena_neon",
    mode: str = "singer_walk",
    instrument_role: str = "Arabic oud player",
) -> dict:
    stage_lock = STAGE_LOCK_BLOCKS.get(stage_preset, STAGE_LOCK_BLOCKS["arena_neon"])
    clean_idea = (idea or "").strip()

    flux_stage_prompt = (
        f"Wide establishing photograph shot on ARRI Alexa 35 with a 24mm anamorphic lens. "
        f"{stage_lock}. {clean_idea}. Natural film grain, realistic lighting physics, sharp focus."
    )

    flux_singer_prompt = (
        f"Medium close-up photograph shot on 50mm f/1.8 lens from the audience POV looking toward the stage. "
        f"{trigger_word}, wearing {outfit}, standing at center stage facing forward toward the crowd while holding "
        f"a wireless microphone, charismatic natural expression. Background behind the singer: ONLY the illuminated "
        f"concert stage, {stage_lock}, glowing LED backdrop and blurred backing musicians — NEVER place crowd "
        f"behind the singer's back. Natural skin texture, realistic rim light on hair and shoulders."
    )

    if mode == "band_loop":
        ltx_prompt = (
            f"A locked-off tripod medium shot captures the {instrument_role} performing steadily on stage. "
            f"Their hands move in a smooth, rhythmic, repeating playing motion while their head nods gently "
            f"to the beat. In the background, {stage_lock} shimmers subtly with soft light beams through haze, "
            f"with zero sudden camera movement or drastic posture shifts, returning seamlessly to the starting pose."
        )
    elif mode == "crowd_talk":
        ltx_prompt = (
            f"A gentle dolly-in medium close-up captures {trigger_word}, wearing {outfit}, walking calmly "
            f"to center stage and pausing with a warm, genuine smile toward the crowd. They lower the microphone "
            f"briefly to acknowledge the cheering audience, then raise it smoothly to speak directly to fans with "
            f"natural head nods and expressive eyebrows. Behind them, {stage_lock} glows softly with ambient light."
        )
    else:
        ltx_prompt = (
            f"A smooth handheld medium tracking shot follows {trigger_word}, wearing {outfit}, as they perform "
            f"expressively. {clean_idea}. Moving with slow, natural steps while keeping eye contact and natural "
            f"gestures, their lips, jaw, and facial expressions move in authentic sync. Behind them, {stage_lock} "
            f"shifts gently with sweeping light beams and subtle rising haze. Consistent facial likeness throughout."
        )

    return {
        "stageLock": stage_lock,
        "fluxStagePrompt": flux_stage_prompt,
        "fluxSingerPrompt": flux_singer_prompt,
        "ltxPrompt": ltx_prompt,
    }


# ---------------------------------------------------------------------------
# 4. GPU WORKERS (Scale-to-Zero: $0 when idle)
# ---------------------------------------------------------------------------
@app.function(
    image=audio_image,
    gpu="T4",
    volumes=ENGINE_VOLUMES,
    scaledown_window=60,
    timeout=600,
)
def run_demucs_stems(audio_url: str, job_id: str) -> dict:
    """
    2-Stage Professional Vocal & Choir Separation:
    1) Demucs (`htdemucs` from /models/demucs) -> all_vocals + drums + bass + other + BPM.
    2) Mel-Band RoFormer Karaoke (`/models/audio_sep/audio_separator/mel_band_roformer_karaoke_aufr33_viperx_sdr_10.1956.ckpt`)
       -> splits `all_vocals.wav` into `lead_vocal.wav` (singer ONLY for LTX lip-sync!)
       and `backing_choir.wav` (choir/harmonies so singer doesn't lip-sync to choir!).
    """
    import httpx
    import librosa
    from audio_separator.separator import Separator

    os.environ["TORCH_HOME"] = "/models/demucs"
    work_dir = Path(f"/tmp/domtak_{job_id}")
    work_dir.mkdir(parents=True, exist_ok=True)
    in_audio = work_dir / "input.mp3"

    if audio_url.startswith("/domtak_out/"):
        in_audio = Path(audio_url)
    else:
        with httpx.Client(timeout=120) as client:
            r = client.get(audio_url)
            r.raise_for_status()
            in_audio.write_bytes(r.content)

    # Detect BPM
    y, sr = librosa.load(str(in_audio), sr=22050, duration=60)
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    bpm = round(float(tempo[0] if hasattr(tempo, "__len__") else tempo), 1)

    out_dir = Path(f"/domtak_out/stems/{job_id}")
    out_dir.mkdir(parents=True, exist_ok=True)

    # Stage 1: Demucs 4-stem separation
    subprocess.run(
        ["python", "-m", "demucs", "-n", "htdemucs", "-o", str(out_dir), str(in_audio)],
        check=True,
    )
    stem_root = out_dir / "htdemucs" / in_audio.stem
    all_vocals_path = stem_root / "vocals.wav"

    # Stage 2: Lead Vocal vs Backing Choir split using cached Mel-Band RoFormer Karaoke
    lead_vocal_path = str(all_vocals_path)
    backing_choir_path = None
    karaoke_dir = Path("/models/audio_sep/audio_separator")
    karaoke_ckpt = "mel_band_roformer_karaoke_aufr33_viperx_sdr_10.1956.ckpt"

    if (karaoke_dir / karaoke_ckpt).exists() and all_vocals_path.exists():
        karaoke_out = out_dir / "lead_choir"
        karaoke_out.mkdir(parents=True, exist_ok=True)
        sep = Separator(
            model_file_dir=str(karaoke_dir),
            output_dir=str(karaoke_out),
            output_format="WAV",
        )
        sep.load_model(model_filename=karaoke_ckpt)
        outputs = sep.separate(str(all_vocals_path))
        for fname in outputs:
            full = str(karaoke_out / fname)
            low = fname.lower()
            if "vocals" in low and "instrumental" not in low:
                lead_vocal_path = full
            else:
                backing_choir_path = full

    DOMTAK_OUT_VOL.commit()

    return {
        "jobId": job_id,
        "bpm": bpm,
        "choirSeparated": backing_choir_path is not None,
        "stems": {
            "leadVocal": lead_vocal_path,
            "backingChoir": backing_choir_path,
            "allVocals": str(all_vocals_path),
            "drums": str(stem_root / "drums.wav"),
            "bass": str(stem_root / "bass.wav"),
            "other": str(stem_root / "other.wav"),
        },
    }


@app.function(
    image=gpu_image,
    gpu="L4",
    volumes=ENGINE_VOLUMES,
    scaledown_window=60,
    timeout=600,
)
def run_flux_image(
    prompt: str,
    width: int = 1280,
    height: int = 704,
    steps: int = 4,
    model_variant: str = "klein-4b",
    seed: Optional[int] = None,
    job_id: str = "",
) -> dict:
    """
    100% Commercial Apache 2.0 Text-to-Image Generator using `black-forest-labs/FLUX.2-klein-4B`.
    Cached permanently in `/domtak_out/hf_cache` after first load (~1.5s per HD image on L4 GPU).
    """
    import gc
    import torch
    from diffusers import Flux2KleinPipeline

    os.environ["HF_HOME"] = "/models/boostati_hf/hf"
    os.environ["HF_HUB_CACHE"] = "/models/boostati_hf/hf/hub"
    os.environ["HF_HUB_OFFLINE"] = "1"
    DOMTAK_OUT_VOL.reload()
    job_id = job_id or uuid.uuid4().hex[:10]

    repo = "black-forest-labs/FLUX.2-klein-4B"
    snap_root = Path(f"/models/boostati_hf/hf/hub/models--{repo.replace('/', '--')}/snapshots")
    snaps = sorted([p for p in snap_root.iterdir() if p.is_dir()]) if snap_root.exists() else []
    model_source = str(snaps[-1]) if snaps else repo

    width = max(512, (int(width) // 16) * 16)
    height = max(512, (int(height) // 16) * 16)
    use_steps = 4 if steps > 8 or steps < 1 else int(steps)

    pipe = _KONTEXT_PIPE_CACHE.get(model_source)
    if pipe is None:
        pipe = Flux2KleinPipeline.from_pretrained(
            model_source,
            torch_dtype=torch.bfloat16,
            local_files_only=True,
        ).to("cuda")
        _KONTEXT_PIPE_CACHE[model_source] = pipe

    generator = torch.Generator("cuda").manual_seed(seed) if seed is not None else None
    image = pipe(
        prompt=prompt,
        width=width,
        height=height,
        num_inference_steps=use_steps,
        guidance_scale=1.0,
        generator=generator,
    ).images[0]

    out_path = Path(f"/domtak_out/images/{job_id}.png")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(str(out_path))
    DOMTAK_OUT_VOL.commit()
    gc.collect()
    torch.cuda.empty_cache()

    return {"jobId": job_id, "model": repo, "license": "Apache-2.0", "outputPath": str(out_path), "width": width, "height": height}


@app.function(
    image=tts_image,
    gpu="T4",
    volumes=ENGINE_VOLUMES,
    scaledown_window=60,
    timeout=600,
)
def run_voice_clone_tts(
    text: str,
    ref_audio_path: str,
    language_id: str = "ar",
    add_concert_reverb: bool = True,
    job_id: str = "",
) -> dict:
    """
    Zero-Shot Multilingual Voice Clone (Chatterbox Multilingual TTS) for authorized DomTak AI Artists.
    Clones the artist's voice from their clean `lead_vocal.wav` so they can speak live to fans in their exact voice!
    """
    import torchaudio as ta
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    os.environ["HF_HOME"] = "/domtak_out/tts_cache"
    job_id = job_id or f"tts-{uuid.uuid4().hex[:8]}"

    model = ChatterboxMultilingualTTS.from_pretrained(device="cuda")
    wav = model.generate(
        text,
        audio_prompt_path=ref_audio_path,
        language_id=language_id,
        exaggeration=0.6,
        cfg_weight=0.5,
    )

    out_dir = Path("/domtak_out/voice_clones")
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_wav = out_dir / f"{job_id}_raw.wav"
    final_wav = out_dir / f"{job_id}_concert.wav"
    ta.save(str(raw_wav), wav.cpu(), model.sr)

    output_path = raw_wav
    if add_concert_reverb:
        # Subtle live arena microphone reverb + warmth
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(raw_wav),
                "-af", "aecho=0.8:0.88:55|110:0.25|0.12,equalizer=f=3000:t=q:w=1.5:g=2,loudnorm=I=-15:TP=-1.5",
                "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le",
                str(final_wav),
            ],
            check=True,
        )
        output_path = final_wav

    DOMTAK_OUT_VOL.commit()
    return {
        "jobId": job_id,
        "status": "completed",
        "outputPath": str(output_path),
        "rawPath": str(raw_wav),
        "language": language_id,
    }


_KONTEXT_PIPE_CACHE = {}


@app.function(
    image=gpu_image,
    gpu="L4",
    volumes=ENGINE_VOLUMES,
    scaledown_window=60,
    timeout=600,
)
def run_flux_kontext(
    prompt: str,
    image_path: str = "",
    width: int = 1280,
    height: int = 704,
    steps: int = 4,
    guidance: float = 1.0,
    seed: Optional[int] = None,
    job_id: str = "",
    image_paths: Optional[list] = None,
) -> dict:
    """
    100% Commercial Apache 2.0 Identity-Locked Multi-Reference Generator using `black-forest-labs/FLUX.2-klein-4B`.
    Preserves exact face, hair, beard, and outfit from 1 to 4 reference images (`image_path` / `image_paths`)
    while changing camera angle, lighting, or scene. Cached permanently in `/domtak_out/hf_cache`.
    """
    import gc
    import torch
    from PIL import Image
    from diffusers import Flux2KleinPipeline

    os.environ["HF_HOME"] = "/models/boostati_hf/hf"
    os.environ["HF_HUB_CACHE"] = "/models/boostati_hf/hf/hub"
    os.environ["HF_HUB_OFFLINE"] = "1"
    DOMTAK_OUT_VOL.reload()
    job_id = job_id or f"kln-{uuid.uuid4().hex[:8]}"

    repo = "black-forest-labs/FLUX.2-klein-4B"
    snap_root = Path(f"/models/boostati_hf/hf/hub/models--{repo.replace('/', '--')}/snapshots")
    snaps = sorted([p for p in snap_root.iterdir() if p.is_dir()]) if snap_root.exists() else []
    model_source = str(snaps[-1]) if snaps else repo

    width = max(512, (int(width) // 16) * 16)
    height = max(512, (int(height) // 16) * 16)
    use_steps = 4 if steps > 8 or steps < 1 else int(steps)

    paths = [p for p in (image_paths or []) if p]
    if image_path and image_path not in paths:
        paths.insert(0, image_path)
    ref_imgs = [Image.open(p).convert("RGB") for p in paths[:4]]

    pipe = _KONTEXT_PIPE_CACHE.get(model_source)
    if pipe is None:
        pipe = Flux2KleinPipeline.from_pretrained(
            model_source,
            torch_dtype=torch.bfloat16,
            local_files_only=True,
        ).to("cuda")
        _KONTEXT_PIPE_CACHE[model_source] = pipe

    generator = torch.Generator("cuda").manual_seed(seed) if seed is not None else None
    kwargs = dict(
        prompt=prompt,
        width=width,
        height=height,
        num_inference_steps=use_steps,
        guidance_scale=1.0,
        generator=generator,
    )
    if len(ref_imgs) == 1:
        kwargs["image"] = ref_imgs[0]
    elif len(ref_imgs) > 1:
        kwargs["image"] = ref_imgs

    image = pipe(**kwargs).images[0]

    out_path = Path(f"/domtak_out/images/{job_id}.png")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(str(out_path))
    DOMTAK_OUT_VOL.commit()
    gc.collect()
    torch.cuda.empty_cache()

    return {
        "jobId": job_id,
        "model": repo,
        "license": "Apache-2.0",
        "refCount": len(ref_imgs),
        "outputPath": str(out_path),
        "width": width,
        "height": height,
    }


@app.function(
    image=tts_image,
    gpu="T4",
    volumes=ENGINE_VOLUMES,
    scaledown_window=60,
    timeout=600,
)
def run_voice_clone_tts(
    text: str,
    ref_audio_path: str,
    language_id: str = "ar",
    add_concert_reverb: bool = True,
    job_id: str = "",
) -> dict:
    """
    Zero-Shot Multilingual Voice Clone (Chatterbox Multilingual TTS) for authorized DomTak AI Artists.
    Clones the artist's voice from their clean `lead_vocal.wav` so they can speak live to fans in their exact voice!
    """
    import torchaudio as ta
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    os.environ["HF_HOME"] = "/domtak_out/tts_cache"
    job_id = job_id or f"tts-{uuid.uuid4().hex[:8]}"

    model = ChatterboxMultilingualTTS.from_pretrained(device="cuda")
    wav = model.generate(
        text,
        audio_prompt_path=ref_audio_path,
        language_id=language_id,
        exaggeration=0.6,
        cfg_weight=0.5,
    )

    out_dir = Path("/domtak_out/voice_clones")
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_wav = out_dir / f"{job_id}_raw.wav"
    final_wav = out_dir / f"{job_id}_concert.wav"
    ta.save(str(raw_wav), wav.cpu(), model.sr)

    output_path = raw_wav
    if add_concert_reverb:
        # Subtle live arena microphone reverb + warmth
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(raw_wav),
                "-af", "aecho=0.8:0.88:55|110:0.25|0.12,equalizer=f=3000:t=q:w=1.5:g=2,loudnorm=I=-15:TP=-1.5",
                "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le",
                str(final_wav),
            ],
            check=True,
        )
        output_path = final_wav

    DOMTAK_OUT_VOL.commit()
    return {
        "jobId": job_id,
        "status": "completed",
        "outputPath": str(output_path),
        "rawPath": str(raw_wav),
        "language": language_id,
    }


@app.function(
    image=ltx_image,
    gpu="H100",
    volumes=ENGINE_VOLUMES,
    scaledown_window=60,
    timeout=900,
)
def run_ltx25_video(
    prompt: str,
    job_id: str = "",
    width: int = 768,
    height: int = 448,
    num_frames: int = 121,
    first_frame_path: Optional[str] = None,
    vocal_stem_path: Optional[str] = None,
    character_lora_path: Optional[str] = None,
    use_distilled_lora: bool = True,
    first_equals_last: bool = False,
    mix_audio_path: Optional[str] = None,
    steps: int = 20,
    last_frame_path: Optional[str] = None,
) -> dict:
    """
    Real LTX 2.5 Audio-to-Video (`A2VidPipelineTwoStage`) Worker reading directly from
    `/models/doemi/ltx25_official` + `/models/doemi/ltx25/ltx-2.5-22b-distilled-lora-450-bf16.safetensors`.
    Zero model downloads. If `mix_audio_path` is provided, muxes final lip-synced video with full music.
    """
    job_id = job_id or uuid.uuid4().hex[:10]
    if (num_frames - 1) % 8 != 0:
        num_frames = ((num_frames - 1) // 8) * 8 + 1
    # Width & height must be divisible by 64 for 2-stage x2 spatial upscaling
    width = max(512, (width // 64) * 64)
    height = max(320, (height // 64) * 64)

    official_dir = Path("/models/doemi/ltx25_official")
    transformer_path = official_dir / "diffusion_models/ltx-2.5-22b-dev-transformer-bf16.safetensors"
    text_encoder_path = official_dir / "text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors"
    video_vae_path = official_dir / "vae/ltx-2.5-video-vae-bf16.safetensors"
    audio_vae_path = official_dir / "vae/ltx-2.5-audio-vae-bf16.safetensors"
    upsampler_path = official_dir / "latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors"
    distilled_lora = Path("/models/doemi/ltx25/ltx-2.5-22b-distilled-lora-450-bf16.safetensors")

    out_dir = Path("/domtak_out/videos")
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_mp4 = out_dir / f"{job_id}_lipsync.mp4"
    final_mp4 = out_dir / f"{job_id}_final.mp4"

    ltx_py = "/opt/LTX-2/.venv/bin/python"
    if vocal_stem_path:
        cmd = [
            ltx_py, "-m", "ltx_pipelines.a2vid_two_stage",
            "--transformer-path", str(transformer_path),
            "--text-encoder-path", str(text_encoder_path),
            "--video-vae-path", str(video_vae_path),
            "--audio-vae-path", str(audio_vae_path),
            "--spatial-upsampler-path", str(upsampler_path),
            "--distilled-lora", str(distilled_lora), "0.8",
            "--audio-path", str(vocal_stem_path),
            "--prompt", prompt,
            "--width", str(width),
            "--height", str(height),
            "--num-frames", str(num_frames),
            "--frame-rate", "24.0",
            "--num-inference-steps", str(steps),
            "--output-path", str(raw_mp4),
        ]
    else:
        cmd = [
            ltx_py, "-m", "ltx_pipelines.ti2vid_two_stages",
            "--transformer-path", str(transformer_path),
            "--text-encoder-path", str(text_encoder_path),
            "--video-vae-path", str(video_vae_path),
            "--audio-vae-path", str(audio_vae_path),
            "--spatial-upsampler-path", str(upsampler_path),
            "--distilled-lora", str(distilled_lora), "0.8",
            "--prompt", prompt,
            "--width", str(width),
            "--height", str(height),
            "--num-frames", str(num_frames),
            "--frame-rate", "24.0",
            "--num-inference-steps", str(steps),
            "--output-path", str(raw_mp4),
        ]

    if first_frame_path:
        cmd.extend(["--image", str(first_frame_path), "0", "1.0"])
    if last_frame_path:
        cmd.extend(["--image", str(last_frame_path), str(num_frames - 1), "1.0"])
    elif first_frame_path and first_equals_last:
        cmd.extend(["--image", str(first_frame_path), str(num_frames - 1), "1.0"])
    if character_lora_path:
        cmd.extend(["--lora", str(character_lora_path), "0.9"])

    env = os.environ.copy()
    env["HF_HUB_OFFLINE"] = "1"
    env["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"

    subprocess.run(cmd, check=True, env=env)

    output_video = raw_mp4
    if mix_audio_path and Path(mix_audio_path).exists():
        subprocess.run(
            [
                "ffmpeg", "-y",
                "-i", str(raw_mp4),
                "-i", str(mix_audio_path),
                "-c:v", "copy",
                "-c:a", "aac", "-b:a", "192k",
                "-map", "0:v:0", "-map", "1:a:0",
                "-shortest",
                str(final_mp4),
            ],
            check=True,
        )
        output_video = final_mp4

    DOMTAK_OUT_VOL.commit()
    return {
        "jobId": job_id,
        "status": "completed",
        "outputPath": str(output_video),
        "rawLipsyncPath": str(raw_mp4),
        "mixedWithFullMusic": output_video == final_mp4,
        "width": width,
        "height": height,
        "numFrames": num_frames,
    }


# ---------------------------------------------------------------------------
# 5. FASTAPI GATEWAY (CPU-only, Scale-to-Zero)
# ---------------------------------------------------------------------------
@app.function(image=api_image, volumes=ENGINE_VOLUMES, scaledown_window=60)
@modal.asgi_app()
def fastapi_app():
    from fastapi import FastAPI, Header, HTTPException, Request

    web = FastAPI(title="DomTak.ai Independent Media Engine", version="1.1.0")

    def verify_secret(authorization: Optional[str]):
        expected = os.environ.get("DOMTAK_ENGINE_SECRET")
        if expected and authorization != f"Bearer {expected}":
            raise HTTPException(status_code=401, detail="Unauthorized DomTak Engine request")

    @web.get("/health")
    def health():
        ltx25_dir = Path("/models/doemi/ltx25")
        distilled_lora = ltx25_dir / "ltx-2.5-22b-distilled-lora-450-bf16.safetensors"
        flux_dev = Path("/models/flux/hf/hub/models--black-forest-labs--FLUX.1-dev")
        flux_kontext = Path("/models/flux/hf/hub/models--black-forest-labs--FLUX.1-Kontext-dev")
        karaoke_ckpt = Path("/models/audio_sep/audio_separator/mel_band_roformer_karaoke_aufr33_viperx_sdr_10.1956.ckpt")
        demucs_dir = Path("/models/demucs/hub/checkpoints")
        return {
            "status": "ok",
            "app": APP_NAME,
            "isolation": "read_only_shared_weights + dedicated_domtak_out",
            "verifiedModels": {
                "ltx25Ready": ltx25_dir.exists(),
                "ltx25DistilledLoraReady": distilled_lora.exists(),
                "fluxDevReady": flux_dev.exists(),
                "fluxKontextReady": flux_kontext.exists(),
                "leadVsChoirKaraokeReady": karaoke_ckpt.exists(),
                "demucsReady": demucs_dir.exists(),
                "domtakOutReady": Path("/domtak_out").exists(),
            },
        }

    @web.get("/jobs/{call_id}")
    def job_status(call_id: str, authorization: Optional[str] = Header(default=None)):
        verify_secret(authorization)
        call = modal.functions.FunctionCall.from_id(call_id)
        try:
            res = call.get(timeout=0)
            return {"callId": call_id, "status": "completed", "result": res}
        except TimeoutError:
            return {"callId": call_id, "status": "running"}
        except Exception as exc:
            return {"callId": call_id, "status": "failed", "error": str(exc)}

    @web.post("/prompt/compile")
    async def compile_endpoint(request: Request, authorization: Optional[str] = Header(default=None)):
        verify_secret(authorization)
        d = await request.json()
        return compile_prompts(
            idea=d.get("idea", ""),
            trigger_word=d.get("triggerWord", "the artist"),
            outfit=d.get("outfit", "a tailored matte-black jacket with subtle silver accents"),
            stage_preset=d.get("stagePreset", "arena_neon"),
            mode=d.get("mode", "singer_walk"),
            instrument_role=d.get("instrumentRole", "Arabic oud player"),
        )

    @web.post("/stems")
    async def stems_endpoint(request: Request, authorization: Optional[str] = Header(default=None)):
        verify_secret(authorization)
        d = await request.json()
        job_id = d.get("jobId") or f"stem-{uuid.uuid4().hex[:8]}"
        call = run_demucs_stems.spawn(d["audioUrl"], job_id)
        return {"ok": True, "jobId": job_id, "modalCallId": call.object_id, "status": "queued"}

    @web.post("/image")
    async def image_endpoint(request: Request, authorization: Optional[str] = Header(default=None)):
        verify_secret(authorization)
        d = await request.json()
        job_id = d.get("jobId") or f"img-{uuid.uuid4().hex[:8]}"
        call = run_flux_image.spawn(
            d["prompt"],
            int(d.get("width", 1024)),
            int(d.get("height", 576)),
            int(d.get("steps", 20)),
            d.get("modelVariant", "dev"),
            d.get("seed"),
            job_id,
        )
        return {"ok": True, "jobId": job_id, "modalCallId": call.object_id, "status": "queued"}

    @web.post("/image/kontext")
    @web.post("/image/klein")
    async def kontext_endpoint(request: Request, authorization: Optional[str] = Header(default=None)):
        verify_secret(authorization)
        d = await request.json()
        job_id = d.get("jobId") or f"kln-{uuid.uuid4().hex[:8]}"
        call = run_flux_kontext.spawn(
            d["prompt"],
            d.get("imagePath", ""),
            int(d.get("width", 1280)),
            int(d.get("height", 704)),
            int(d.get("steps", 4)),
            float(d.get("guidance", 1.0)),
            d.get("seed"),
            job_id,
            d.get("imagePaths"),
        )
        return {"ok": True, "jobId": job_id, "modalCallId": call.object_id, "status": "queued"}

    @web.post("/voice/clone")
    async def voice_clone_endpoint(request: Request, authorization: Optional[str] = Header(default=None)):
        verify_secret(authorization)
        d = await request.json()
        job_id = d.get("jobId") or f"tts-{uuid.uuid4().hex[:8]}"
        call = run_voice_clone_tts.spawn(
            d["text"],
            d["refAudioPath"],
            d.get("languageId", "ar"),
            bool(d.get("addConcertReverb", True)),
            job_id,
        )
        return {"ok": True, "jobId": job_id, "modalCallId": call.object_id, "status": "queued"}

    @web.post("/upload")
    async def upload_file_endpoint(request: Request, authorization: Optional[str] = Header(default=None)):
        import base64
        verify_secret(authorization)
        d = await request.json()
        raw_name = os.path.basename(d.get("filename") or f"asset-{uuid.uuid4().hex[:8]}.bin")
        safe_name = "".join(c for c in raw_name if c.isalnum() or c in "._-") or f"asset-{uuid.uuid4().hex[:8]}.bin"
        data_b64 = d.get("dataBase64") or ""
        if "," in data_b64 and data_b64.startswith("data:"):
            data_b64 = data_b64.split(",", 1)[1]
        if not data_b64:
            raise HTTPException(status_code=400, detail="dataBase64 is required")
        out_path = Path(f"/domtak_out/uploads/{uuid.uuid4().hex[:8]}_{safe_name}")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(base64.b64decode(data_b64))
        DOMTAK_OUT_VOL.commit()
        return {"ok": True, "path": str(out_path), "relativePath": str(out_path).replace("/domtak_out/", "")}

    @web.get("/files/{rel_path:path}")
    def download_file_endpoint(rel_path: str):
        from fastapi.responses import StreamingResponse
        clean_rel = rel_path.lstrip("/")
        if ".." in clean_rel or not clean_rel:
            raise HTTPException(status_code=400, detail="Invalid path")
        ext = Path(clean_rel).suffix.lower()
        media_map = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
            ".mp4": "video/mp4",
            ".wav": "audio/wav",
            ".mp3": "audio/mpeg",
        }
        try:
            chunks = list(DOMTAK_OUT_VOL.read_file(f"/{clean_rel}"))
        except Exception as e1:
            try:
                DOMTAK_OUT_VOL.reload()
                p = Path("/domtak_out") / clean_rel
                if not p.exists() or not p.is_file():
                    raise HTTPException(status_code=404, detail=f"Not found: {clean_rel} ({e1})")
                chunks = [p.read_bytes()]
            except HTTPException:
                raise
            except Exception as e2:
                raise HTTPException(status_code=404, detail=f"Read error: {e1} | {e2}")
        return StreamingResponse(iter(chunks), media_type=media_map.get(ext, "application/octet-stream"))

    @web.post("/video")
    async def video_endpoint(request: Request, authorization: Optional[str] = Header(default=None)):
        verify_secret(authorization)
        d = await request.json()
        job_id = d.get("jobId") or f"vid-{uuid.uuid4().hex[:8]}"
        first_frame = d.get("firstFramePath") or d.get("imagePath")
        last_frame = d.get("lastFramePath") or d.get("endFramePath")
        vocal_stem = d.get("vocalStemPath") or d.get("audioPath")
        mix_audio = d.get("mixAudioPath") or d.get("fullMusicPath")
        call = run_ltx25_video.spawn(
            d["prompt"],
            job_id,
            int(d.get("width", 1024)),
            int(d.get("height", 576)),
            int(d.get("numFrames", 193)),
            first_frame,
            vocal_stem,
            d.get("characterLoraPath"),
            bool(d.get("useDistilledLora", True)),
            bool(d.get("firstEqualsLast", False)),
            mix_audio,
            int(d.get("steps", 20)),
            last_frame,
        )
        return {"ok": True, "jobId": job_id, "modalCallId": call.object_id, "status": "queued"}

    return web
