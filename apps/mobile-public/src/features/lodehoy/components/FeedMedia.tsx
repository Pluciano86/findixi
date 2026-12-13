// Foto o video de una publicación de Lo de Hoy (lodehoy.js): marco vertical u horizontal según la proporción,
// el video suena solo cuando se ve y repite el trozo escogido (clip_start_sec / clip_end_sec).
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, useWindowDimensions } from 'react-native';

type Size = { w: number; h: number } | null;

export function useMediaFrame(width: number, size: Size) {
  const { height: vh } = useWindowDimensions();
  const maxH = Math.min(vh * 0.6, 560);
  const portrait = Boolean(size && size.h > size.w);
  if (!width) return { portrait, height: 220, maxH };
  if (portrait) return { portrait, height: Math.max(220, maxH), maxH };
  const ratio = size && size.w > 0 ? size.h / size.w : 9 / 16;
  return { portrait, height: Math.min(width * ratio, maxH), maxH };
}

type ClipVideoProps = {
  uri: string;
  active: boolean;
  muted: boolean;
  clipStart?: number | null;
  clipEnd?: number | null;
  loopWhole?: boolean;
  contentFit: 'cover' | 'contain';
  onSize?: (s: { w: number; h: number }) => void;
  nativeControls?: boolean;
};

export function ClipVideo({ uri, active, muted, clipStart, clipEnd, loopWhole, contentFit, onSize, nativeControls }: ClipVideoProps) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = Boolean(loopWhole);
    p.muted = true;
    p.timeUpdateEventInterval = 0.25;
  });
  const onSizeRef = useRef(onSize);
  onSizeRef.current = onSize;

  const rango = () => {
    const dur = Number.isFinite(player.duration) ? player.duration : 0;
    const start = Math.max(0, Number(clipStart) || 0);
    let end = Number.isFinite(Number(clipEnd)) && Number(clipEnd) > start ? Number(clipEnd) : dur;
    if (dur > 0) end = Math.min(dur, end);
    if (!Number.isFinite(end) || end <= start) end = dur > start ? dur : start + 0.1;
    return { start, end };
  };

  useEffect(() => {
    const subs = [
      player.addListener('sourceLoad', (payload) => {
        const track = payload.availableVideoTracks?.[0];
        if (track?.size?.width && track.size.height) onSizeRef.current?.({ w: track.size.width, h: track.size.height });
        if (!loopWhole) {
          const { start } = rango();
          if (start > 0) player.currentTime = start;
        }
      }),
      player.addListener('timeUpdate', ({ currentTime }) => {
        if (loopWhole) return;
        const { start, end } = rango();
        if (end > 0 && currentTime >= end - 0.04) {
          player.currentTime = start;
        }
      }),
      player.addListener('playToEnd', () => {
        if (loopWhole) return;
        player.currentTime = rango().start;
        player.play();
      }),
    ];
    return () => subs.forEach((s) => s.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, clipStart, clipEnd, loopWhole]);

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (active) {
      const { start, end } = rango();
      if (!loopWhole && (player.currentTime < start || player.currentTime > end)) player.currentTime = start;
      player.play();
    } else {
      player.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, active]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit={contentFit}
      nativeControls={Boolean(nativeControls)}
    />
  );
}

/** Tamaño natural de una foto remota. */
export function useImageSize(uri: string, enabled = true): Size {
  const [size, setSize] = useState<Size>(null);
  useEffect(() => {
    if (!enabled || !uri) return;
    let vivo = true;
    Image.getSize(
      uri,
      (w, h) => {
        if (vivo) setSize({ w, h });
      },
      () => undefined
    );
    return () => {
      vivo = false;
    };
  }, [uri, enabled]);
  return size;
}

export const mediaStyles = StyleSheet.create({
  frame: { width: '100%', backgroundColor: '#f3f4f6', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});

