import React, { useRef, useState } from 'react';
import { Play, Pause, MoreHorizontal, Heart, Plus, MessageSquare, DollarSign, FileCheck2, Flag } from 'lucide-react';
import type { Track } from '../types';
import type { Lang } from '../i18n';

interface VideoCardProps {
  track: Track;
  lang: Lang;
  isActive: boolean;
  isPlaying: boolean;
  menuOpen: boolean;
  onOpenVideo: (track: Track) => void;
  onSelectArtist: (artistId: string) => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onLike: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onOpenComments: (track: Track) => void;
  onOpenTip: (track: Track) => void;
  onOpenLicense: (track: Track) => void;
  onOpenReport: (track: Track) => void;
  artistAvatar?: string;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  track,
  lang,
  isActive,
  isPlaying,
  menuOpen,
  onOpenVideo,
  onSelectArtist,
  onToggleMenu,
  onCloseMenu,
  onLike,
  onAddToPlaylist,
  onOpenComments,
  onOpenTip,
  onOpenLicense,
  onOpenReport,
  artistAvatar
}) => {
  const ar = lang === 'ar';
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const [hovering, setHovering] = useState(false);

  const handleMouseEnter = () => {
    setHovering(true);
    if (previewRef.current && track.videoUrl) {
      previewRef.current.currentTime = 2;
      previewRef.current.play().catch(() => {});
    }
  };

  const handleMouseLeave = () => {
    setHovering(false);
    if (previewRef.current) {
      previewRef.current.pause();
      previewRef.current.currentTime = 0;
    }
  };

  return (
    <div
      className={`group relative rounded-2xl bg-zinc-900/50 hover:bg-zinc-900/90 border transition p-2.5 flex flex-col ${
        isActive ? 'border-violet-500/70 bg-zinc-900' : 'border-zinc-800/70 hover:border-zinc-700'
      }`}
    >
      {/* YouTube Global Standard: 16:9 Widescreen + Hover Video Preview + Centered Play Icon */}
      <div
        onClick={() => onOpenVideo(track)}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`relative aspect-video rounded-xl bg-gradient-to-br ${track.coverGradient} overflow-hidden cursor-pointer shadow-lg`}
      >
        {/* Static Poster Cover */}
        {track.coverUrl && (
          <img
            src={track.coverUrl}
            alt={track.title}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
              hovering && track.videoUrl ? 'opacity-0' : 'opacity-100'
            }`}
          />
        )}

        {/* Live Muted Video Preview on Hover */}
        {track.videoUrl && (
          <video
            ref={previewRef}
            src={track.videoUrl}
            muted
            loop
            playsInline
            preload="metadata"
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
              hovering ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {/* Centered Play Button (YouTube Video Standard) */}
        <div className="absolute inset-0 bg-black/15 group-hover:bg-black/30 transition flex items-center justify-center">
          <div
            className={`w-14 h-14 rounded-full bg-black/65 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-2xl transition duration-200 ${
              hovering || isActive ? 'scale-105 opacity-100' : 'scale-95 opacity-85'
            }`}
          >
            {isActive && isPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ms-0.5" />
            )}
          </div>
        </div>

        {/* Top-Start Live Preview Indicator */}
        {hovering && (
          <span className="absolute top-2 start-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-semibold text-white">
            {ar ? 'معاينة حية' : 'Preview'}
          </span>
        )}

        {/* Bottom-End Duration Badge */}
        <span className="absolute bottom-2 end-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-bold text-white">
          {formatDuration(track.durationSec)}
        </span>
      </div>

      {/* YouTube Standard Info Row: Artist Avatar + Title + Channel + Views + Menu */}
      <div className="pt-3 px-1 flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => onSelectArtist(track.artistId)}
          className="w-9 h-9 rounded-full overflow-hidden shrink-0 border border-white/10 cursor-pointer mt-0.5"
        >
          {artistAvatar ? (
            <img src={artistAvatar} alt={track.artistName} className="w-full h-full object-cover" />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${track.coverGradient}`} />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <h3
            onClick={() => onOpenVideo(track)}
            className="font-bold text-white text-sm leading-snug line-clamp-2 cursor-pointer hover:text-violet-200 transition"
          >
            {track.title}
          </h3>
          <button
            type="button"
            onClick={() => onSelectArtist(track.artistId)}
            className="text-xs text-zinc-400 hover:text-white mt-0.5 block truncate cursor-pointer"
          >
            {track.artistName}
          </button>
          <div className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5">
            <span>
              {track.plays.toLocaleString()} {ar ? 'مشاهدة' : 'views'}
            </span>
            <span>•</span>
            <span className="text-violet-400">#{track.genre}</span>
          </div>
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={onToggleMenu}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={onCloseMenu} />
              <div className="absolute end-0 bottom-10 z-30 w-48 rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 text-xs space-y-0.5">
                <button
                  onClick={() => {
                    onLike(track);
                    onCloseMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                >
                  <Heart className="w-3.5 h-3.5 text-rose-400" />
                  {ar ? `إعجاب (${track.likes})` : `Like (${track.likes})`}
                </button>
                <button
                  onClick={() => {
                    onAddToPlaylist(track);
                    onCloseMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  {ar ? 'إضافة للمكتبة' : 'Save to Library'}
                </button>
                <button
                  onClick={() => {
                    onOpenComments(track);
                    onCloseMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-zinc-200 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-violet-400" />
                  {ar ? 'التعليقات' : 'Comments'}
                </button>
                <button
                  onClick={() => {
                    onOpenTip(track);
                    onCloseMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-amber-300 cursor-pointer"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  {ar ? 'دعم الفنان' : 'Support Artist'}
                </button>
                <button
                  onClick={() => {
                    onOpenLicense(track);
                    onCloseMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-emerald-300 cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  {ar ? `ترخيص ($${track.licensePriceUsd})` : `License ($${track.licensePriceUsd})`}
                </button>
                <button
                  onClick={() => {
                    onOpenReport(track);
                    onCloseMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 text-rose-400 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {ar ? 'تبليغ (48 ساعة)' : 'Report (48h SLA)'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
