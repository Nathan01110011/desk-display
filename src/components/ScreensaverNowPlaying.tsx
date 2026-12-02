import { Music2 } from 'lucide-react';
import type { SpotifyNowPlaying } from '@/types';

interface ScreensaverNowPlayingProps {
  spotify: SpotifyNowPlaying | null;
  light?: boolean;
  prominent?: boolean;
  className?: string;
}

// View-only Spotify information. Large portrait treatments are intentionally
// independent of CSS media queries because Pi Frame rotates the UI in software
// while the underlying Chromium viewport remains landscape.
export function ScreensaverNowPlaying({
  spotify,
  light = false,
  prominent = false,
  className = '',
}: ScreensaverNowPlayingProps) {
  if (!spotify?.isPlaying || !spotify.title) return null;

  const progress = spotify.durationMs > 0
    ? Math.max(0, Math.min(100, spotify.progressMs / spotify.durationMs * 100))
    : 0;

  return (
    <div
      data-screensaver-now-playing
      data-music-size={prominent ? 'prominent' : 'standard'}
      className={`pointer-events-none flex w-full min-w-0 items-center overflow-hidden rounded-2xl border shadow-xl
        ${prominent ? 'max-w-[760px] gap-5 p-5' : 'max-w-[560px] gap-4 p-4'}
        ${light ? 'border-black/20 bg-white/90 text-[#252723]' : 'border-white/25 bg-black/70 text-white'}
        ${className}`}
    >
      <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-black/15 ${prominent ? 'size-[104px]' : 'size-[76px]'}`}>
        {spotify.albumImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={spotify.albumImageUrl} alt="" className="size-full object-cover" />
        ) : <Music2 size={prominent ? 40 : 32} aria-hidden="true" className="opacity-75" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className={`font-black uppercase tracking-[0.12em] opacity-75 ${prominent ? 'text-[14px]' : 'text-xs'}`}>Now playing</span>
        <span
          data-screensaver-song-title
          className={`line-clamp-2 font-extrabold leading-[1.12] ${prominent ? 'text-[30px]' : 'text-[23px]'}`}
          title={spotify.title}
        >{spotify.title}</span>
        <span
          data-screensaver-song-artist
          className={`truncate font-semibold leading-tight opacity-90 ${prominent ? 'text-[21px]' : 'text-[17px]'}`}
          title={spotify.artist}
        >{spotify.artist}</span>
        {spotify.durationMs > 0 && (
          <div className={`mt-2 w-full overflow-hidden rounded-full ${prominent ? 'h-2' : 'h-1.5'} ${light ? 'bg-black/20' : 'bg-white/25'}`}>
            <div className={`h-full rounded-full ${light ? 'bg-[#454d44]' : 'bg-white/90'}`} style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}
