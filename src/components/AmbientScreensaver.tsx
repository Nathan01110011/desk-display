'use client';

import { useEffect, useRef } from 'react';
import type { AmbientOverlayMode, AmbientPalette, AmbientScreensaverType, SpotifyNowPlaying } from '@/types';
import { ScreensaverMeetingReminders, type ScreensaverMeetings } from './ScreensaverNextMeeting';
import { ScreensaverNowPlaying } from './ScreensaverNowPlaying';
import { paintAmbient } from '@/lib/ambientEffects';
import { KoiPondSimulation } from '@/lib/koiSimulation';

export interface AmbientScreensaverProps {
  kind: AmbientScreensaverType;
  palette: AmbientPalette;
  overlay: AmbientOverlayMode;
  now: Date;
  spotify: SpotifyNowPlaying | null;
  meetings: ScreensaverMeetings;
  portrait?: boolean;
}

export function AmbientCanvas({ kind, palette, preview = false, paused = false }: { kind: AmbientScreensaverType; palette: AmbientPalette; preview?: boolean; paused?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let disposed = false;
    let frame = 0;
    let animationFrame = 0;
    let previousTime = -Infinity;
    let width = 1;
    let height = 1;
    let visible = true;
    // Separate seed and state per canvas; koi never restart every paint frame.
    const pond = kind === 'koi' ? new KoiPondSimulation(Math.floor(Math.random() * 4294967296)) : undefined;

    const resize = () => {
      // Pi Frame rotates the parent with CSS, so its visual bounding rectangle
      // swaps axes. Canvas pixels must be sized to the untransformed layout.
      const layoutWidth = Math.max(1, canvas.clientWidth);
      const layoutHeight = Math.max(1, canvas.clientHeight);
      // Miniatures use the same artwork geometry, drawn into a smaller backing store.
      const scale = preview ? 640 / Math.max(layoutWidth, layoutHeight) : 1;
      width = Math.round(layoutWidth * scale);
      height = Math.round(layoutHeight * scale);
      // Do not allocate a 4K/Retina canvas on resource-constrained Pi hardware.
      const ratio = preview ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(layoutWidth * ratio);
      canvas.height = Math.round(layoutHeight * ratio);
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      paintAmbient(ctx, { kind, palette, width, height, time: performance.now() / 1000 * 0.55, frame, pond });
    };

    const draw = (timestamp: number) => {
      if (disposed) return;
      animationFrame = window.requestAnimationFrame(draw);
      if (document.hidden || !visible || reducedMotion.matches || timestamp - previousTime < 1000 / (preview ? 10 : 30)) return;
      previousTime = timestamp;
      paintAmbient(ctx, { kind, palette, width, height, time: timestamp / 1000 * 0.55, frame: frame++, pond });
    };

    const handleVisibility = () => {
      if (!document.hidden) previousTime = -Infinity;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const intersection = preview ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }) : null;
    intersection?.observe(canvas);
    resize();
    if (!paused && !reducedMotion.matches) animationFrame = window.requestAnimationFrame(draw);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      observer.disconnect();
      intersection?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.cancelAnimationFrame(animationFrame);
    };
  }, [kind, palette, preview, paused]);

  return <canvas ref={canvasRef} data-ambient-preview={preview ? palette : undefined} className="absolute inset-0 block size-full" />;
}

export function AmbientScreensaver({ kind, palette, overlay, now, spotify, meetings, portrait = false }: AmbientScreensaverProps) {
  const hasMeetings = Boolean(meetings.now || meetings.later);
  const displayTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const displayDate = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div
      data-screensaver={kind}
      data-ambient-overlay={overlay}
      data-ambient-palette={palette}
      data-ambient-layout={portrait ? 'portrait' : 'landscape'}
      className="absolute inset-0 h-full w-full overflow-hidden bg-[#020710] text-white"
    >
      {/* Entire screen is the artwork: no lamp silhouette, frame, or border. */}
      <AmbientCanvas kind={kind} palette={palette} />
      {overlay !== 'none' && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-[clamp(14px,2.8vw,42px)]">
          <div className={'flex w-full min-w-0 gap-5 ' + (portrait ? 'flex-col items-start' : 'flex-row items-start justify-between')}>
            <div className="max-w-full rounded-2xl border border-white/15 bg-black/65 px-[clamp(16px,2vw,28px)] py-[clamp(12px,1.5vw,18px)] shadow-[0_10px_35px_rgba(0,0,0,0.3)]">
              <time className="block text-[clamp(38px,5vw,86px)] font-extralight leading-none tracking-[-0.065em] tabular-nums" dateTime={now.toISOString()}>{displayTime}</time>
              {overlay === 'full' && <div className="mt-2 text-[18px] font-bold tracking-wide text-white/90">{displayDate}</div>}
            </div>
            {overlay === 'full' && <ScreensaverNowPlaying spotify={spotify} prominent={portrait} className={portrait ? 'w-full' : 'max-w-[min(42vw,560px)]'} />}
          </div>
          {overlay === 'full' && hasMeetings && (
            <ScreensaverMeetingReminders
              meetings={meetings}
              now={now}
              floating
              portrait={portrait}
            />
          )}
        </div>
      )}
    </div>
  );
}
