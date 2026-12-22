import { useCallback, useEffect, useRef, useState } from 'react';

export function useTimelinePlayback(duration: number) {
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      lastTickRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }

    const tick = (now: number) => {
      if (lastTickRef.current !== null) {
        const dt = ((now - lastTickRef.current) / 1000) * playbackRate;
        setCurrentTime((prev) => {
          const next = prev + dt;
          return next >= duration ? next % Math.max(0.1, duration) : next;
        });
      }
      lastTickRef.current = now;
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, duration, playbackRate]);

  const seek = useCallback(
    (t: number) => {
      setCurrentTime(Math.max(0, Math.min(duration, t)));
    },
    [duration]
  );

  const togglePlay = useCallback(() => setIsPlaying((p) => !p), []);

  return {
    currentTime,
    isPlaying,
    playbackRate,
    setIsPlaying,
    setPlaybackRate,
    togglePlay,
    seek,
  };
}
