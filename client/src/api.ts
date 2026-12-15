import type { AiSeries, Artist, AuthUser, DashboardData, Playlist, TaksResponse, Track, TrackComment, Transaction } from './types';

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('domtak_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function registerAccount(payload: Record<string, unknown>): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Registration failed');
  return data;
}

export async function loginAccount(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Login failed');
  return data;
}

export async function fetchMe(token: string): Promise<AuthUser | null> {
  const res = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.user || null;
}

export async function upgradeToDomTakPlan(tier: 'domtak_audio' | 'domtak_full'): Promise<{ user: AuthUser; message: string }> {
  const res = await fetch('/api/auth/upgrade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ tier })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upgrade failed');
  return data;
}

export async function fetchAdPortalData() {
  const res = await fetch('/api/ads/campaigns');
  return res.json();
}

export async function createAdCampaign(formData: FormData) {
  const res = await fetch('/api/ads/campaigns', {
    method: 'POST',
    body: formData
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to launch campaign');
  return data;
}

export async function trackAdClick(campaignId: string) {
  await fetch(`/api/v1/ads/click/${campaignId}`, { method: 'POST' });
}

export async function generateAdApiKey(partnerName: string) {
  const res = await fetch('/api/ads/api-keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ partnerName })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to generate API key');
  return data;
}

export async function testServeAdApi(params: { format: string; genre: string; country: string; apiKey?: string }) {
  const sp = new URLSearchParams({ format: params.format, genre: params.genre, country: params.country });
  const headers: Record<string, string> = {};
  if (params.apiKey) headers['X-DomTak-Ad-Key'] = params.apiKey;
  const res = await fetch(`/api/v1/ads/serve?${sp.toString()}`, { headers });
  return res.json();
}

export async function fetchTracks(params?: { q?: string; genre?: string; videoOnly?: boolean }): Promise<Track[]> {
  const sp = new URLSearchParams();
  if (params?.q) sp.set('q', params.q);
  if (params?.genre && params.genre !== 'All') sp.set('genre', params.genre);
  if (params?.videoOnly) sp.set('videoOnly', 'true');
  const res = await fetch(`/api/tracks?${sp.toString()}`, { headers: authHeaders() });
  const data = await res.json();
  return data.tracks || [];
}

export async function fetchArtists(): Promise<Artist[]> {
  const res = await fetch('/api/artists', { headers: authHeaders() });
  const data = await res.json();
  return data.artists || [];
}

export async function toggleFollowArtist(artistId: string): Promise<{ followers: number; isFollowing: boolean }> {
  const res = await fetch(`/api/artists/${artistId}/follow`, {
    method: 'POST',
    headers: authHeaders()
  });
  return res.json();
}

export async function fetchPlaylists(): Promise<Playlist[]> {
  const res = await fetch('/api/playlists', { headers: authHeaders() });
  const data = await res.json();
  return data.playlists || [];
}

export async function createPlaylist(name: string, description = ''): Promise<{ playlist: Playlist }> {
  const res = await fetch('/api/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ name, description })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not create playlist');
  return data;
}

export async function addTrackToPlaylist(playlistId: string, trackId: string): Promise<{ message: string }> {
  const res = await fetch(`/api/playlists/${playlistId}/tracks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ trackId })
  });
  return res.json();
}

export async function fetchComments(trackId: string): Promise<TrackComment[]> {
  const res = await fetch(`/api/tracks/${trackId}/comments`);
  const data = await res.json();
  return data.comments || [];
}

export async function postComment(trackId: string, body: string, timestampSec = 0): Promise<{ comment: TrackComment }> {
  const res = await fetch(`/api/tracks/${trackId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ body, timestampSec })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to comment');
  return data;
}

export async function fetchDashboard(): Promise<DashboardData> {
  const res = await fetch('/api/monetization/dashboard', { headers: authHeaders() });
  return res.json();
}

export async function fetchCreatorAnalytics(artistId?: string) {
  const sp = artistId ? `?artistId=${encodeURIComponent(artistId)}` : '';
  const res = await fetch(`/api/creator/analytics${sp}`, { headers: authHeaders() });
  return res.json();
}

export async function recordPlay(trackId: string, mode: 'audio' | 'video' | 'car_mode' = 'audio'): Promise<void> {
  await fetch(`/api/tracks/${trackId}/play`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ mode })
  });
}

export async function likeTrack(trackId: string): Promise<{ likes: number }> {
  const res = await fetch(`/api/tracks/${trackId}/like`, {
    method: 'POST',
    headers: authHeaders()
  });
  return res.json();
}

export async function sendTip(trackId: string, amountUsd: number, supporterName: string): Promise<{ transaction: Transaction; message: string }> {
  const res = await fetch('/api/monetization/tip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ trackId, amountUsd, supporterName })
  });
  return res.json();
}

export interface SyncLicenseCertificate {
  certificateId: string;
  trackTitle: string;
  artistName: string;
  isrc: string;
  buyerName: string;
  amountUsd: number;
  issuedAt: string;
  whitelist: {
    tiktok: string;
    instagram: string;
    facebook: string;
  };
}

export async function buySyncLicense(
  trackId: string,
  buyerName: string,
  whitelist?: { tiktok?: string; instagram?: string; facebook?: string }
): Promise<{ transaction: Transaction; certificate: SyncLicenseCertificate; message: string }> {
  const res = await fetch('/api/monetization/license', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({
      trackId,
      buyerName,
      whitelistTiktok: whitelist?.tiktok || '',
      whitelistInstagram: whitelist?.instagram || '',
      whitelistFacebook: whitelist?.facebook || ''
    })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'License purchase failed');
  return data;
}

export async function requestPayout(artistId: string, amountUsd: number, method = 'Stripe Connect'): Promise<{ message: string }> {
  const res = await fetch('/api/monetization/payout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ artistId, amountUsd, method })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Payout request failed');
  return data;
}

export async function reportTrackTakedown(trackId: string, reporterEmail: string, reason: string, details: string): Promise<{ message: string }> {
  const res = await fetch('/api/compliance/takedown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ trackId, reporterEmail, reason, details })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Report failed');
  return data;
}

export async function uploadTrack(formData: FormData): Promise<{ track: Track; message: string }> {
  const res = await fetch('/api/tracks/upload', {
    method: 'POST',
    headers: authHeaders(),
    body: formData
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data;
}

export async function createArtist(payload: {
  name: string;
  handle: string;
  accountType: 'ai_persona' | 'human_artist' | 'ai_label';
  creatorCategory?: 'singer' | 'dj' | 'comedian' | 'influencer' | 'studio';
  labelId?: string | null;
  genre: string;
  bio: string;
  socialLinks?: { youtube?: string; tiktok?: string; instagram?: string };
}): Promise<{ artist: Artist }> {
  const res = await fetch('/api/artists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create artist');
  return data;
}

export async function updateArtistBranding(artistId: string, formData: FormData): Promise<{ ok: boolean; artist: Artist }> {
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/branding`, {
    method: 'POST',
    headers: { ...authHeaders() },
    body: formData
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update branding');
  return data;
}

function getOrCreateSessionId(): string {
  let sid = localStorage.getItem('domtak_session_id');
  if (!sid) {
    sid = `dt-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('domtak_session_id', sid);
  }
  return sid;
}

export async function fetchTaks(category?: string): Promise<TaksResponse> {
  const qs = new URLSearchParams({ sessionId: getOrCreateSessionId() });
  if (category && category !== 'All') qs.set('category', category);
  const res = await fetch(`/api/taks?${qs.toString()}`, { headers: authHeaders() });
  return res.json();
}

export async function recordTakBehavior(payload: {
  takId: string;
  eventType: 'quick_skip' | 'dwell_50' | 'complete_100' | 'replay_loop' | 'like' | 'unlike' | 'save' | 'share' | 'follow';
  watchMs?: number;
  durationMs?: number;
  sessionId?: string;
}): Promise<{
  ok: boolean;
  weightApplied: number;
  takStats: { views: number; likes: number; replays: number };
  topInterests: { category: string; score: number }[];
}> {
  const res = await fetch('/api/taks/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ ...payload, sessionId: getOrCreateSessionId() })
  });
  return res.json();
}

export async function fetchSeries(): Promise<AiSeries[]> {
  const qs = new URLSearchParams({ sessionId: getOrCreateSessionId() });
  const res = await fetch(`/api/series?${qs.toString()}`, { headers: authHeaders() });
  const data = await res.json();
  return data.series || [];
}

export async function saveSeriesProgress(payload: {
  episodeId: string;
  seriesId: string;
  progressSec: number;
  durationSec: number;
  completed?: boolean;
}): Promise<void> {
  await fetch('/api/series/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ ...payload, sessionId: getOrCreateSessionId() })
  });
}

export async function createSeries(payload: {
  creatorId: string;
  creatorName: string;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  genre: string;
  genreAr: string;
  releaseYear: number;
}): Promise<{ series: AiSeries }> {
  const res = await fetch('/api/series', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create series');
  return data;
}

export async function addSeriesEpisode(seriesId: string, formData: FormData): Promise<void> {
  const res = await fetch(`/api/series/${seriesId}/episodes`, {
    method: 'POST',
    headers: authHeaders(),
    body: formData
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to add episode');
}

export async function publishTak(formData: FormData): Promise<void> {
  const res = await fetch('/api/taks', {
    method: 'POST',
    headers: authHeaders(),
    body: formData
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to publish Tak');
}

export async function fetchLoraJobs(artistId?: string): Promise<import('./types').CharacterLoraJob[]> {
  const qs = artistId ? `?artistId=${encodeURIComponent(artistId)}` : '';
  const res = await fetch(`/api/lora/jobs${qs}`, { headers: authHeaders() });
  const data = await res.json();
  return data.jobs || [];
}

export async function createLoraJob(formData: FormData): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch('/api/lora/jobs', {
    method: 'POST',
    headers: authHeaders(),
    body: formData
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create Character LoRA job');
  return data.job;
}

export async function triggerLoraAngles(jobId: string): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch(`/api/lora/jobs/${jobId}/generate-angles`, {
    method: 'POST',
    headers: authHeaders()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Angle generation failed');
  return data.job;
}

export async function regenerateLoraAngle(
  jobId: string,
  angleId: string,
  note = ''
): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch(`/api/lora/jobs/${jobId}/angles/${encodeURIComponent(angleId)}/regenerate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ note })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Single angle regeneration failed');
  return data.job;
}

export async function approveLoraAngle(
  jobId: string,
  angleId: string,
  approved: boolean
): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch(`/api/lora/jobs/${jobId}/angles/${encodeURIComponent(angleId)}/approve`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ approved })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Angle approval update failed');
  return data.job;
}

export async function approveAllLoraAngles(jobId: string): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch(`/api/lora/jobs/${jobId}/approve-sheet`, {
    method: 'POST',
    headers: authHeaders()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Approve all angles failed');
  return data.job;
}

export async function triggerLoraMotion(jobId: string): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch(`/api/lora/jobs/${jobId}/generate-motion`, {
    method: 'POST',
    headers: authHeaders()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Motion clips generation failed');
  return data.job;
}

export async function regenerateLoraMotionClip(
  jobId: string,
  clipId: string,
  note = ''
): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch(`/api/lora/jobs/${jobId}/motion/${encodeURIComponent(clipId)}/regenerate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ note })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Motion clip regeneration failed');
  return data.job;
}

export async function triggerLoraTrain(jobId: string): Promise<import('./types').CharacterLoraJob> {
  const res = await fetch(`/api/lora/jobs/${jobId}/train`, {
    method: 'POST',
    headers: authHeaders()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Character training failed');
  return data.job;
}

export async function pollLoraTrainStatus(
  jobId: string
): Promise<{ modalStatus: string; job: import('./types').CharacterLoraJob }> {
  const res = await fetch(`/api/lora/jobs/${jobId}/poll-train`, {
    method: 'GET',
    headers: authHeaders()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Poll status failed');
  return { modalStatus: data.modalStatus || data.job?.status || 'running', job: data.job };
}

export async function deleteLoraJob(jobId: string): Promise<void> {
  const res = await fetch(`/api/lora/jobs/${jobId}`, {
    method: 'DELETE',
    headers: authHeaders()
  });
  if (!res.ok) throw new Error('Failed to delete job');
}

export async function uploadArtistVoiceProfile(
  artistId: string,
  formData: FormData
): Promise<{ artist: import('./types').Artist; voiceRefUrl: string; voiceRefModalPath: string }> {
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice`, {
    method: 'POST',
    headers: authHeaders(),
    body: formData
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Voice profile upload failed');
  return data;
}

export async function generateArtistVoiceSpeech(
  artistId: string,
  text: string,
  languageId = 'ar',
  emotion = 'neutral'
): Promise<{ audioUrl: string; audioModalPath: string; dialect: string }> {
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice/speak`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ text, languageId, emotion })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Voice speech generation failed');
  return data;
}

export async function uploadArtistLiveMicAudio(
  artistId: string,
  audioBlob: Blob,
  filename = 'mic_line.webm'
): Promise<{ audioUrl: string; audioModalPath: string }> {
  const fd = new FormData();
  fd.append('audio', audioBlob, filename);
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice/record`, {
    method: 'POST',
    headers: authHeaders(),
    body: fd
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Live mic upload failed');
  return data;
}

export interface CharacterVaultItem {
  id: string;
  artistId: string;
  kind: 'audio' | 'video';
  title: string;
  url: string;
  modalPath?: string | null;
  source?: string;
  promotedToCina?: boolean;
  createdAt: string;
}

export async function fetchArtistVoiceHistory(
  artistId: string,
  promotedOnly = false
): Promise<CharacterVaultItem[]> {
  const qs = promotedOnly ? '?promotedOnly=1' : '';
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice/history${qs}`, {
    headers: authHeaders()
  });
  const data = await res.json();
  return data.items || [];
}

export async function renameArtistVoiceHistoryItem(
  artistId: string,
  itemId: string,
  title: string
): Promise<{ id: string; title: string }> {
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice/history/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ title })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Rename failed');
  return data;
}

export async function togglePromoteVaultItemToCina(
  artistId: string,
  itemId: string,
  promotedToCina: boolean
): Promise<{ id: string; promotedToCina: boolean }> {
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice/history/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ promotedToCina })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Promote update failed');
  return data;
}

export type CinaProjectType = 'series' | 'music_video' | 'short_film' | 'commercial' | 'taks_9_16';

export interface CinaProject {
  id: string;
  ownerArtistId?: string | null;
  projectType: CinaProjectType;
  title: string;
  seasonNum: number;
  episodeNum: number;
  episodeTitle: string;
  characterArtistId?: string | null;
  status: string;
  blueprint?: any;
  createdAt: string;
  updatedAt: string;
}

export async function fetchCinaProjects(ownerArtistId?: string): Promise<CinaProject[]> {
  const qs = ownerArtistId ? `?ownerArtistId=${encodeURIComponent(ownerArtistId)}` : '';
  const res = await fetch(`/api/cina/projects${qs}`, { headers: authHeaders() });
  const data = await res.json();
  return data.projects || [];
}

export async function createCinaProject(payload: {
  ownerArtistId?: string;
  projectType: CinaProjectType;
  title: string;
  seasonNum?: number;
  episodeNum?: number;
  episodeTitle?: string;
  characterArtistId?: string | null;
}): Promise<CinaProject> {
  const res = await fetch('/api/cina/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create project');
  return data.project;
}

export async function updateCinaProject(
  projectId: string,
  payload: Partial<{
    title: string;
    seasonNum: number;
    episodeNum: number;
    episodeTitle: string;
    characterArtistId: string | null;
    status: string;
  }>
): Promise<CinaProject> {
  const res = await fetch(`/api/cina/projects/${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update project');
  return data.project;
}

export async function deleteCinaProject(projectId: string): Promise<void> {
  const res = await fetch(`/api/cina/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    headers: authHeaders()
  });
  if (!res.ok) throw new Error('Failed to delete project');
}

export async function deleteArtistVoiceHistoryItem(artistId: string, itemId: string): Promise<void> {
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice/history/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
    headers: authHeaders()
  });
  if (!res.ok) throw new Error('Delete failed');
}

export async function generateArtistTalkingVideo(
  artistId: string,
  audioModalPath: string,
  scenePrompt = ''
): Promise<{ videoUrl: string; videoModalPath: string }> {
  const res = await fetch(`/api/artists/${encodeURIComponent(artistId)}/voice/talking-video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ audioModalPath, scenePrompt })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Talking video generation failed');
  return data;
}
