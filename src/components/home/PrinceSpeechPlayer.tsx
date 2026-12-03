'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import domMedia from '@/data/domMedia.json';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const SPEED_OPTIONS = [1, 1.25, 1.5];
const PRINCE_VIDEO_SRC = '/media/prince-speech-hd.mp4?v=3';

export function PrinceSpeechPlayer() {
  const containerRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number>(0);

  // Staged media loading: Stage 1 (Hero) finishes first; Prince video downloads 0 bytes until hover (Stage 2) or Play click (Stage 3).
  const [heroReady, setHeroReady] = useState(false);
  const [videoAttached, setVideoAttached] = useState(false);

  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(59);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverTime, setHoverTime] = useState<{ pct: number; label: string } | null>(null);
  const [dragging, setDragging] = useState(false);

  const scheduleHideControls = useCallback(() => {
    window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (videoRef.current && !videoRef.current.paused && !videoRef.current.ended) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2500);
    }
  }, []);

  useEffect(() => {
    const win = window as Window & { __albahaHeroReady?: boolean };
    if (win.__albahaHeroReady) {
      setHeroReady(true);
    }
    const onHeroReady = () => setHeroReady(true);
    window.addEventListener('albaha:hero-ready', onHeroReady, { once: true });
    const fallbackTimer = window.setTimeout(() => setHeroReady(true), 4500);

    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('albaha:hero-ready', onHeroReady);
      window.clearTimeout(fallbackTimer);
      document.removeEventListener('fullscreenchange', onFsChange);
      window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const prefetchMetadataOnIntent = useCallback(() => {
    if (heroReady && !videoAttached) {
      setVideoAttached(true);
    }
  }, [heroReady, videoAttached]);

  const startPlayback = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    // Pause background Hero video so 100% network & decode focus stays on the Prince's speech
    const heroVideo = document.getElementById('heroVideo') as HTMLVideoElement | null;
    if (heroVideo && !heroVideo.paused) {
      heroVideo.pause();
    }

    if (!video.getAttribute('src')) {
      video.src = PRINCE_VIDEO_SRC;
    }
    video.preload = 'auto';
    setVideoAttached(true);
    setStarted(true);
    setEnded(false);
    if (video.ended) video.currentTime = 0;

    const playPromise = video.play();
    if (playPromise) {
      playPromise.catch(() => {
        // Browser autoplay policy fallback — keep controls accessible
      });
    }
    scheduleHideControls();
  }, [scheduleHideControls]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!started || video.paused || video.ended) {
      startPlayback();
    } else {
      video.pause();
      window.clearTimeout(hideTimerRef.current);
      setControlsVisible(true);
    }
  }, [started, startPlayback]);

  const seekByClientX = useCallback((clientX: number) => {
    const bar = progressRef.current;
    const video = videoRef.current;
    if (!bar || !video || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetTime = ratio * duration;
    video.currentTime = targetTime;
    setCurrentTime(targetTime);
    if (ended) setEnded(false);
  }, [duration, ended]);

  const handleScrubPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    seekByClientX(e.clientX);
    scheduleHideControls();
  };

  const handleScrubPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const bar = progressRef.current;
    if (!bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverTime({ pct: ratio * 100, label: formatTime(ratio * duration) });
    if (dragging) {
      seekByClientX(e.clientX);
    }
  };

  const handleScrubPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const toggleMute = (e: MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && volume === 0) {
      video.volume = 0.7;
      setVolume(0.7);
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = nextVol;
    video.muted = nextVol === 0;
    setVolume(nextVol);
    setMuted(nextVol === 0);
  };

  const cycleSpeed = (e: MouseEvent) => {
    e.stopPropagation();
    const nextIdx = (speedIndex + 1) % SPEED_OPTIONS.length;
    setSpeedIndex(nextIdx);
    if (videoRef.current) {
      videoRef.current.playbackRate = SPEED_OPTIONS[nextIdx];
    }
  };

  const toggleFullscreen = (e: MouseEvent) => {
    e.stopPropagation();
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else {
      const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      vid?.webkitEnterFullscreen?.();
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <figure
      ref={containerRef}
      className={`intro-badge prince-video-card${started ? ' is-started' : ''}${playing ? ' is-playing' : ''}${ended ? ' is-ended' : ''}${controlsVisible || !playing ? ' show-controls' : ''}`}
      onMouseEnter={prefetchMetadataOnIntent}
      onFocus={prefetchMetadataOnIntent}
      onMouseMove={() => {
        if (started) scheduleHideControls();
      }}
      onMouseLeave={() => {
        if (started && playing && !dragging) {
          window.clearTimeout(hideTimerRef.current);
          setControlsVisible(false);
        }
      }}
    >
      {/* Staged AI-Enhanced Full HD 1080p Video — Zero bytes downloaded until hover (after Hero) or Play click */}
      <video
        ref={videoRef}
        className="prince-video-el"
        src={videoAttached ? PRINCE_VIDEO_SRC : undefined}
        poster={domMedia.cityCover}
        playsInline
        disablePictureInPicture
        controlsList="nodownload noplaybackrate"
        preload={videoAttached ? (started ? 'auto' : 'metadata') : 'none'}
        aria-label="كلمة صاحب السمو الملكي الأمير الدكتور حسام بن سعود بن عبدالعزيز أمير منطقة الباحة"
        onClick={togglePlay}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onProgress={(e) => {
          const vid = e.currentTarget;
          if (vid.buffered.length > 0 && vid.duration > 0) {
            setBufferedPct(Math.min(100, (vid.buffered.end(vid.buffered.length - 1) / vid.duration) * 100));
          }
        }}
        onPlay={() => {
          setPlaying(true);
          setEnded(false);
          scheduleHideControls();
        }}
        onPause={() => {
          setPlaying(false);
          window.clearTimeout(hideTimerRef.current);
          setControlsVisible(true);
        }}
        onEnded={() => {
          setPlaying(false);
          setEnded(true);
          window.clearTimeout(hideTimerRef.current);
          setControlsVisible(true);
        }}
      />

      {/* Initial Poster Image Layer (Current Al-Baha Vista) — fades away cleanly once Play is pressed */}
      <img
        className="photo prince-poster-img"
        data-embedded-photo="cityCover"
        src={domMedia.cityCover}
        alt="إطلالة مدينة الباحة — كلمة صاحب السمو الملكي الأمير الدكتور حسام بن سعود بن عبدالعزيز"
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        aria-hidden={started}
      />

      {/* Minimal Pre-Play Overlay (Single Clean Glass Play Button + Royal Caption) — disappears on Play */}
      <div
        className="prince-intro-overlay"
        aria-hidden={started}
        onClick={startPlayback}
      >
        <button
          type="button"
          className="prince-play-btn"
          onClick={(e) => {
            e.stopPropagation();
            startPlayback();
          }}
          aria-label="تشغيل كلمة صاحب السمو الملكي الأمير الدكتور حسام بن سعود بن عبدالعزيز أمير منطقة الباحة"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8.6 7.05c0-1.02 1.11-1.65 1.98-1.13l8.04 4.95c.83.51.83 1.75 0 2.26l-8.04 4.95c-.87.52-1.98-.11-1.98-1.13V7.05Z" />
          </svg>
        </button>

        <figcaption className="prince-royal-caption">
          <span className="prince-royal-accent" aria-hidden="true" />
          <div className="prince-royal-text">
            <strong className="prince-royal-title">
              كلمة صاحب السمو الملكي الأمير الدكتور حسام بن سعود بن عبدالعزيز
            </strong>
            <span className="prince-royal-subtitle">أمير منطقة الباحة</span>
          </div>
        </figcaption>
      </div>

      {/* Subtle Mid-Watch Resume / Replay Button (without bringing back the title overlay) */}
      {started && !playing ? (
        <button
          type="button"
          className="prince-center-resume"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={ended ? 'إعادة تشغيل الفيديو' : 'استئناف التشغيل'}
        >
          {ended ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8.6 7.05c0-1.02 1.11-1.65 1.98-1.13l8.04 4.95c.83.51.83 1.75 0 2.26l-8.04 4.95c-.87.52-1.98-.11-1.98-1.13V7.05Z" />
            </svg>
          )}
        </button>
      ) : null}

      {/* Executive Custom Video Control Bar (Active Once Playback Starts) */}
      {started ? (
        <div
          className="prince-controls-dock"
          dir="ltr"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            ref={progressRef}
            className="prince-scrubber"
            role="slider"
            tabIndex={0}
            aria-label="تقديم أو إرجاع الفيديو"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            onPointerDown={handleScrubPointerDown}
            onPointerMove={handleScrubPointerMove}
            onPointerUp={handleScrubPointerUp}
            onPointerLeave={() => {
              if (!dragging) setHoverTime(null);
            }}
            onKeyDown={(e) => {
              const vid = videoRef.current;
              if (!vid) return;
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                vid.currentTime = Math.min(duration, vid.currentTime + 5);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                vid.currentTime = Math.max(0, vid.currentTime - 5);
              }
            }}
          >
            {hoverTime ? (
              <span className="prince-scrub-tip" style={{ left: `${hoverTime.pct}%` }}>
                {hoverTime.label}
              </span>
            ) : null}
            <div className="prince-scrub-track">
              <div className="prince-scrub-buffered" style={{ width: `${bufferedPct}%` }} />
              <div className="prince-scrub-fill" style={{ width: `${progressPct}%` }} />
              <div className="prince-scrub-thumb" style={{ left: `${progressPct}%` }} />
            </div>
          </div>

          <div className="prince-controls-row">
            <div className="prince-controls-group">
              <button
                type="button"
                className="prince-ctrl-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}
                title={playing ? 'إيقاف مؤقت' : 'تشغيل'}
              >
                {playing ? (
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="5" width="4" height="14" rx="1.2" />
                    <rect x="14" y="5" width="4" height="14" rx="1.2" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                  </svg>
                )}
              </button>

              <div className="prince-vol-wrap">
                <button
                  type="button"
                  className="prince-ctrl-btn"
                  onClick={toggleMute}
                  aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                  title={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                >
                  {muted || volume === 0 ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                      <path d="m22 9-6 6" />
                      <path d="m16 9 6 6" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </svg>
                  )}
                </button>
                <input
                  type="range"
                  className="prince-vol-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  style={{ '--vol-pct': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
                  aria-label="مستوى الصوت"
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                />
              </div>

              <span className="prince-time-readout">
                {formatTime(currentTime)} <span className="prince-time-sep">/</span> {formatTime(duration)}
              </span>
            </div>

            <div className="prince-controls-group">
              <button
                type="button"
                className="prince-speed-btn"
                onClick={cycleSpeed}
                aria-label="تغيير سرعة التشغيل"
                title="سرعة التشغيل"
              >
                {SPEED_OPTIONS[speedIndex]}×
              </button>
              <button
                type="button"
                className="prince-ctrl-btn"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
                title={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
              >
                {isFullscreen ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                    <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                    <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                    <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 8V5a2 2 0 0 1 2-2h3" />
                    <path d="M16 3h3a2 2 0 0 1 2 2v3" />
                    <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
                    <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </figure>
  );
}
