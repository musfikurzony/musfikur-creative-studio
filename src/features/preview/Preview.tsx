import { Camera, ChevronFirst, ChevronLast, Maximize, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { stepFrame } from '@/features/timeline/stepFrame';
import type { PreviewPlayer, VisiblePicture } from '@/services/video/PreviewPlayer';
import { safeFileName, saveFile } from '@/services/saveFile';
import { formatTimecode } from '@/core/time/format';
import { micros } from '@/core/time/micros';
import { notify } from '@/stores/notificationStore';
import { errorMessage } from '@/stores/errorMessage';
import { usePlaybackStore } from '@/stores/playbackStore';
import { usePreviewStore } from '@/stores/previewStore';
import { useSmallCopyStore } from '@/stores/smallCopyStore';
import { useUiStore, type PreviewQuality } from '@/stores/uiStore';
import { PlacementHandles } from './PlacementHandles';
import { PreviewMenu } from './PreviewMenu';
import { useSmallCopies } from './useSmallCopies';

const clock = {
  getPosition: () => {
    const { getScrub, getPosition } = usePlaybackStore.getState();
    return getScrub() ?? getPosition();
  },
  // While the playhead is dragged, single frames are shown.
  isPlaying: () => usePlaybackStore.getState().status !== 'stopped' && usePlaybackStore.getState().getScrub() === undefined,
};

const SHARPNESS: Record<PreviewQuality, number> = { full: 1, half: 1 / 2, quarter: 1 / 4 };

/** The picture at the playhead, in the project's shape. */
export function Preview({ project }: { project: Project }) {
  const { clips, tracks, settings, assets, luts, effects } = project;
  const { width, height } = settings.canvas;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const player = useRef<PreviewPlayer>(undefined);
  const latest = useRef({ clips, tracks, settings, luts, effects });
  const [problems, setProblems] = useState<ReadonlyMap<string, unknown>>(new Map());
  const [loadError, setLoadError] = useState<string>();

  const quality = useUiStore((state) => state.previewQuality);
  const sharpness = useRef(SHARPNESS[quality]);
  const fit = useRef<() => void>(undefined);
  useSmallCopies(project);

  const [visible, setVisible] = useState<VisiblePicture[]>([]);
  const playing = usePlaybackStore((state) => state.status !== 'stopped');
  const draft = usePreviewStore((state) => state.draft);
  const lockedTracks = useMemo(() => new Set(tracks.filter((track) => track.locked).map((track) => track.id)), [tracks]);

  useEffect(() => {
    const shown = draft ? clips.map((clip) => (clip.id === draft.clipId ? { ...clip, ...draft.change } : clip)) : clips;
    latest.current = { clips: shown, tracks, settings, luts, effects };
    player.current?.setProject(latest.current);
  }, [clips, tracks, settings, luts, effects, draft]);

  useEffect(() => {
    sharpness.current = SHARPNESS[quality];
    fit.current?.();
  }, [quality]);

  useEffect(
    () =>
      useSmallCopyStore.subscribe(({ ready }, { ready: before }) => {
        if (ready === before) return;
        for (const id of new Set([...ready, ...before])) if (ready.has(id) !== before.has(id)) player.current?.reload(id);
      }),
    [],
  );

  useEffect(() => {
    const [canvas, box] = [canvasRef.current, boxRef.current];
    if (!canvas || !box) return;
    let active = true;
    const resize = () => {
      const scale = (window.devicePixelRatio || 1) * sharpness.current;
      player.current?.resize(box.clientWidth * scale, box.clientHeight * scale);
    };
    fit.current = resize;
    const observer = new ResizeObserver(resize);
    observer.observe(box);
    // Loaded when a preview is first shown, because the decoder is large.
    Promise.all([import('@/services/video/PreviewPlayer'), import('./openStoredPicture'), import('./loadStoredMix')]).then(
      ([{ PreviewPlayer }, { openForPreview }, { loadStoredMix }]) => {
        if (!active) return;
        player.current = new PreviewPlayer(canvas, latest.current, openForPreview, loadStoredMix, clock, setProblems, setVisible);
        resize();
      },
      (error: unknown) => active && setLoadError(errorMessage(error)),
    );
    return () => {
      active = false;
      observer.disconnect();
      player.current?.dispose();
      player.current = undefined;
    };
  }, []);

  const empty = clips.length === 0;
  const [saving, setSaving] = useState(false);
  async function saveStill() {
    setSaving(true);
    try {
      const time = clock.getPosition();
      const [{ renderStill }, { openStoredPicture }, { loadStoredMix }] = await Promise.all([import('@/services/video/renderStill'), import('./openStoredPicture'), import('./loadStoredMix')]);
      saveFile(await renderStill(project, time, openStoredPicture, loadStoredMix), `${safeFileName(project.name)} ${formatTimecode(micros(time)).replaceAll(':', '-')}.png`);
    } catch (error) {
      notify({ tone: 'error', title: 'The picture wasn’t saved', detail: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-testid="canvas-frame" className="flex h-full flex-col bg-[#141516]">
      <div className="grid min-h-0 flex-1 place-items-center overflow-hidden p-3 [container-type:size]">
        <div
          ref={boxRef}
          className="relative border border-line bg-black"
          style={{ aspectRatio: `${width} / ${height}`, width: `min(100cqw, 100cqh * ${width / height})` }}
        >
          <canvas ref={canvasRef} data-testid="preview" role="img" aria-label="Preview" className="absolute inset-0 size-full object-contain" />
          {!playing && <PlacementHandles projectId={project.id} canvas={settings.canvas} clips={clips} lockedTracks={lockedTracks} visible={visible} />}
          {(problems.size > 0 || loadError) && (
            <div role="status" className="absolute inset-x-2 bottom-2 grid gap-1 rounded-md bg-bg/90 p-2.5 text-[13px]">
              {loadError && <p>The preview didn’t start. {loadError}</p>}
              {[...problems].map(([id, error]) => (
                <p key={id} className="flex gap-2">
                  <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-danger" />
                  <span>
                    <span className="font-medium">{assets.find((asset) => asset.id === id)?.name ?? 'A clip'}</span> can’t be shown. {errorMessage(error)}
                  </span>
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="flex h-10 shrink-0 items-center justify-center gap-1">
        <Tip label="Previous frame (,)">
          <button type="button" aria-label="Previous frame" disabled={empty} className={buttonClass('ghost', 'icon')} onClick={() => stepFrame(project, -1)}>
            <ChevronFirst size={17} aria-hidden="true" />
          </button>
        </Tip>
        <Tip label="Next frame (.)">
          <button type="button" aria-label="Next frame" disabled={empty} className={buttonClass('ghost', 'icon')} onClick={() => stepFrame(project, 1)}>
            <ChevronLast size={17} aria-hidden="true" />
          </button>
        </Tip>
        <span className="mx-2 text-[12px] text-muted tabular-nums">
          {width} × {height}
        </span>
        <PreviewMenu />
        <Tip label="Save this picture as a PNG image">
          <button type="button" aria-label="Save this picture" disabled={empty || saving} className={buttonClass('ghost', 'icon')} onClick={() => void saveStill()}>
            <Camera size={16} aria-hidden="true" />
          </button>
        </Tip>
        {document.fullscreenEnabled && (
          <Tip label="Full screen">
            <button type="button" aria-label="Full screen" className={buttonClass('ghost', 'icon')} onClick={() => void boxRef.current?.requestFullscreen()}>
              <Maximize size={16} aria-hidden="true" />
            </button>
          </Tip>
        )}
      </div>
    </div>
  );
}
