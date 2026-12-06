import React, { useState } from 'react';
import { Play, Clapperboard, ArrowRight, ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import type { AiSeries, SeriesEpisode } from '../types';
import type { Lang } from '../i18n';

interface SeriesHubProps {
  lang: Lang;
  seriesList: AiSeries[];
  initialSeriesId?: string | null;
  onPlayEpisode: (series: AiSeries, episode: SeriesEpisode) => void;
}

export const SeriesHub: React.FC<SeriesHubProps> = ({
  lang,
  seriesList,
  initialSeriesId = null,
  onPlayEpisode
}) => {
  const isAr = lang === 'ar';
  const [selectedId, setSelectedId] = useState<string | null>(initialSeriesId);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);

  const selectedSeries = selectedId ? seriesList.find((s) => s.id === selectedId) || null : null;

  if (selectedSeries) {
    const seasonNumbers = Array.from(
      new Set([
        ...Array.from({ length: Math.max(1, selectedSeries.totalSeasons) }, (_, i) => i + 1),
        ...selectedSeries.episodes.map((e) => e.seasonNumber)
      ])
    ).sort((a, b) => a - b);
    const activeSeason = seasonNumbers.includes(selectedSeason) ? selectedSeason : seasonNumbers[0] || 1;
    const seasonEpisodes = selectedSeries.episodes.filter((e) => e.seasonNumber === activeSeason);

    return (
      <div className="space-y-6">
        <button
          onClick={() => {
            setSelectedId(null);
            setSelectedSeason(1);
          }}
          className="inline-flex items-center gap-2 text-xs font-bold text-zinc-300 hover:text-white bg-zinc-900 border border-zinc-800 px-3.5 py-2 rounded-xl transition cursor-pointer"
        >
          {isAr ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          {isAr ? 'العودة لجميع المسلسلات' : 'Back to All Series'}
        </button>

        {/* Series Cinematic Banner */}
        <div className="relative rounded-3xl overflow-hidden border border-zinc-800 min-h-[260px] flex items-end">
          <img
            src={selectedSeries.bannerUrl || selectedSeries.posterUrl || '/images/hero-stage.jpg'}
            alt={selectedSeries.title}
            className="absolute inset-0 w-full h-full object-cover opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/75 to-transparent" />
          <div className="relative z-10 p-6 sm:p-8 max-w-2xl space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-full bg-violet-600/30 border border-violet-500/40 text-violet-200 text-[11px] font-bold">
                {isAr ? selectedSeries.genreAr : selectedSeries.genre}
              </span>
              <span className="text-xs text-zinc-400">
                {selectedSeries.releaseYear} • {seasonNumbers.length}{' '}
                {isAr ? (seasonNumbers.length > 1 ? 'مواسم' : 'موسم') : seasonNumbers.length > 1 ? 'Seasons' : 'Season'} •{' '}
                {selectedSeries.episodes.length} {isAr ? 'حلقات' : 'Episodes'}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              {isAr ? selectedSeries.titleAr : selectedSeries.title}
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed">
              {isAr ? selectedSeries.descriptionAr : selectedSeries.description}
            </p>
            {(seasonEpisodes[0] || selectedSeries.episodes[0]) && (
              <button
                onClick={() => onPlayEpisode(selectedSeries, seasonEpisodes[0] || selectedSeries.episodes[0])}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-white text-black font-extrabold text-sm hover:bg-zinc-200 transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {isAr ? `ابدأ مشاهدة الموسم ${activeSeason}` : `Watch Season ${activeSeason}`}
              </button>
            )}
          </div>
        </div>

        {/* Season Switcher + Episodes List */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-extrabold">
              {isAr ? `الحلقات — الموسم ${activeSeason}` : `Episodes — Season ${activeSeason}`}
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              {seasonNumbers.map((sNum) => (
                <button
                  key={sNum}
                  onClick={() => setSelectedSeason(sNum)}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    activeSeason === sNum
                      ? 'bg-violet-600 text-white shadow-md'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {isAr ? `الموسم ${sNum}` : `Season ${sNum}`}
                </button>
              ))}
            </div>
          </div>

          {seasonEpisodes.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/50 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
              {isAr ? 'لا توجد حلقات في هذا الموسم بعد.' : 'No episodes in this season yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {seasonEpisodes.map((ep) => {
                const progressPct = ep.durationSec > 0 ? Math.min(100, Math.round((ep.progressSec / ep.durationSec) * 100)) : 0;
                return (
                  <div
                    key={ep.id}
                    onClick={() => onPlayEpisode(selectedSeries, ep)}
                    className="group cursor-pointer rounded-2xl bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800 hover:border-violet-500/40 p-3 flex gap-4 items-center transition"
                  >
                    <div className="relative w-36 aspect-video rounded-xl overflow-hidden bg-zinc-950 shrink-0">
                      <img
                        src={ep.thumbnailUrl || selectedSeries.posterUrl || '/images/hero-stage.jpg'}
                        alt={ep.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                      <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                        <div className="w-10 h-10 rounded-full bg-white/90 text-black flex items-center justify-center">
                          <Play className="w-4 h-4 fill-current" />
                        </div>
                      </div>
                      {progressPct > 0 && (
                        <div className="absolute bottom-0 inset-x-0 h-1 bg-zinc-800">
                          <div className="h-full bg-violet-500" style={{ width: `${progressPct}%` }} />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-violet-400">
                          S{ep.seasonNumber} • E{ep.episodeNumber}
                        </span>
                        <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                          {ep.completed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          0:{String(ep.durationSec).padStart(2, '0')}
                        </span>
                      </div>
                      <h4 className="text-sm font-extrabold text-white truncate">
                        {isAr ? ep.titleAr : ep.title}
                      </h4>
                      <p className="text-xs text-zinc-400 line-clamp-2">
                        {isAr ? ep.descriptionAr : ep.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-extrabold flex items-center gap-2">
          <Clapperboard className="w-5 h-5 text-violet-400" />
          {isAr ? 'مسلسلات AI الحصرية' : 'DomTak AI Series'}
        </h2>
        <p className="text-xs text-zinc-400 mt-1">
          {isAr
            ? 'مسلسلات ومواسم كاملة مصنوعة بالذكاء الاصطناعي — مع حفظ تلقائي لآخر ثانية وصلت لها.'
            : 'Original AI-produced series & seasons with automatic Continue Watching.'}
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
        {seriesList.map((s) => (
          <div
            key={s.id}
            onClick={() => setSelectedId(s.id)}
            className="group cursor-pointer space-y-2.5"
          >
            <div className="relative aspect-[2/3] rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 group-hover:border-violet-500/50 transition shadow-lg">
              <img
                src={s.posterUrl || '/images/nova-cover.jpg'}
                alt={s.title}
                className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
              <div className="absolute top-3 inset-x-3 flex items-center justify-between">
                <span className="px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md text-[10px] font-bold text-violet-300 border border-white/10">
                  {isAr ? s.genreAr : s.genre}
                </span>
              </div>
              <div className="absolute bottom-3 inset-x-3 space-y-1">
                <div className="text-sm font-extrabold text-white leading-snug">
                  {isAr ? s.titleAr : s.title}
                </div>
                <div className="text-[11px] text-zinc-300">
                  {s.episodes.length} {isAr ? 'حلقات' : 'Episodes'} • {s.releaseYear}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
