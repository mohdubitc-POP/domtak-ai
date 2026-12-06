import type { Artist, AuthUser, DashboardData, Playlist, Track, TrackComment, Transaction } from './types';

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

export async function buySyncLicense(trackId: string, buyerName: string): Promise<{ transaction: Transaction; message: string }> {
  const res = await fetch('/api/monetization/license', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ trackId, buyerName })
  });
  return res.json();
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
  labelId?: string | null;
  genre: string;
  bio: string;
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
