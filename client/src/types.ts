export interface AuthUser {
  id: string;
  role: 'label' | 'artist' | 'listener' | 'admin';
  email: string;
  displayName: string;
  country: string;
  legalEntityName?: string | null;
  rosterSize?: string | null;
  payoutCurrency: string;
  personaCategory?: string | null;
  subscriptionTier: 'free' | 'domtak_audio' | 'domtak_full' | 'domtak_plus';
  artistId?: string | null;
  verificationStatus: string;
  createdAt: string;
}

export interface RoyaltySplit {
  id?: string;
  recipientName: string;
  recipientEmail?: string | null;
  roleLabel: string;
  sharePercent: number;
}

export interface Artist {
  id: string;
  ownerUserId?: string | null;
  name: string;
  handle: string;
  accountType: 'ai_persona' | 'human_artist' | 'digital_twin' | 'ai_label';
  creatorCategory?: 'singer' | 'dj' | 'comedian' | 'influencer' | 'studio';
  labelId: string | null;
  bio: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  socialLinks?: { website?: string; instagram?: string; x?: string; facebook?: string };
  loraPath?: string | null;
  trailerUrl?: string | null;
  voiceRefUrl?: string | null;
  voiceRefModalPath?: string | null;
  voiceDialect?: string | null;
  voiceEngine?: string | null;
  voiceCapsulePath?: string | null;
  avatarGradient: string;
  genre: string;
  followers: number;
  monthlyListeners: number;
  isFollowing?: boolean;
  verificationStatus: 'unlinked' | 'pending_link' | 'verified_original_ai' | 'verified_digital_twin' | 'verified_human';
  externalIdentityId: string | null;
  earnings: {
    fanPoweredRoyalties: number;
    tips: number;
    syncLicenses: number;
    paidOut?: number;
    availableToWithdraw?: number;
  };
}

export interface Track {
  id: string;
  releaseId?: string | null;
  title: string;
  artistId: string;
  artistName: string;
  genre: string;
  category?: string;
  releaseType?: 'Single' | 'EP' | 'Album';
  language?: string;
  explicit?: boolean;
  isrc?: string;
  durationSec: number;
  audioUrl: string;
  videoUrl: string | null;
  hlsUrl?: string | null;
  hasVideo: boolean;
  coverUrl?: string | null;
  coverGradient: string;
  plays: number;
  likes: number;
  description?: string;
  hashtags?: string;
  lyrics?: string;
  visibility?: 'public' | 'unlisted' | 'private' | 'scheduled';
  scheduledAt?: string | null;
  commentsEnabled?: boolean;
  isMadeForKids?: boolean;
  identifaiAssetId?: string | null;
  aiDisclosure: {
    isAiGenerated: boolean;
    toolUsed: string;
    humanContribution: string;
    commercialRightsConfirmed: boolean;
    originalityCheckPassed: boolean;
  };
  licensePriceUsd: number;
  royaltySplits?: RoyaltySplit[];
  createdAt: string;
}

export interface Playlist {
  id: string;
  userId: string;
  name: string;
  description: string;
  isPublic: boolean;
  tracks: Track[];
  createdAt: string;
}

export interface TrackComment {
  id: string;
  trackId: string;
  trackTitle?: string;
  trackHasVideo?: boolean;
  artistId?: string;
  parentId?: string | null;
  authorName: string;
  body: string;
  timestampSec: number;
  isPinned?: boolean;
  isCreatorReply?: boolean;
  isHidden?: boolean;
  createdAt: string;
}

export interface Transaction {
  id: string;
  type: 'fan_tip' | 'sync_license' | 'subscription';
  trackId: string | null;
  trackTitle: string;
  artistId: string | null;
  buyerName: string;
  amountUsd: number;
  creatorShareUsd: number;
  platformFeeUsd: number;
  licenseCertificateId?: string;
  createdAt: string;
}

export interface PayoutRecord {
  id: string;
  artistId: string;
  amountUsd: number;
  currency: string;
  method: string;
  status: string;
  createdAt: string;
}

export interface TakShort {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  titleAr: string;
  caption: string;
  captionAr: string;
  videoUrl: string;
  hlsUrl?: string | null;
  posterUrl?: string | null;
  category: string;
  mood: string;
  language: string;
  tags: string[];
  linkedTrackId?: string | null;
  linkedSeriesId?: string | null;
  durationSec: number;
  views: number;
  likes: number;
  replays: number;
  affinityScore: number;
  createdAt: string;
}

export interface TaksResponse {
  taks: TakShort[];
  personalization: {
    active: boolean;
    strategy: string;
    topInterests: { category: string; score: number }[];
  };
}

export interface SeriesEpisode {
  id: string;
  seriesId: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  videoUrl: string;
  hlsUrl?: string | null;
  thumbnailUrl?: string | null;
  durationSec: number;
  plays: number;
  progressSec: number;
  completed: boolean;
}

export interface AiSeries {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  posterUrl?: string | null;
  bannerUrl?: string | null;
  coverGradient: string;
  genre: string;
  genreAr: string;
  language: string;
  releaseYear: number;
  totalSeasons: number;
  episodes: SeriesEpisode[];
}

export interface DashboardData {
  totals: {
    fanPoweredRoyalties: number;
    tips: number;
    syncLicenses: number;
    availableToWithdraw: number;
    grandTotal: number;
  };
  artists: Artist[];
  recentTransactions: Transaction[];
  recentPayouts: PayoutRecord[];
}

export type CharacterLoraMode = 'pro_multi_angle' | 'single_photo_expand' | 'generate_new';
export type CharacterLoraStatus = 'draft' | 'angles_ready' | 'angles_approved' | 'motion_ready' | 'training' | 'completed' | 'failed';

export interface CharacterLoraJob {
  id: string;
  artistId: string;
  triggerToken: string;
  mode: CharacterLoraMode;
  status: CharacterLoraStatus;
  prompt: string;
  sourcePhotos: { url: string; filename?: string; modalPath?: string }[];
  angleSheet: {
    id: string;
    label: string;
    labelAr?: string;
    url: string;
    modalPath?: string;
    seed?: number;
    prompt?: string;
    approved?: boolean;
  }[];
  motionClips: {
    id?: string;
    label: string;
    labelAr?: string;
    url: string;
    modalPath?: string;
    caption?: string;
    source?: string;
  }[];
  loraPath: string | null;
  identifaiAssetId?: string | null;
  trainCallId?: string | null;
  rulesAccepted: boolean;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}
