import { CircleHelp } from 'lucide-react';
import { useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Modal } from '@/components/ui/Modal';
import { Tip } from '@/components/ui/Tip';

const STEPS = [
  ['Move', 'Drag the bar with the clip’s name. Edges snap to each other and to the playhead.'],
  ['Trim', 'Drag the left or right edge of a clip. Drag it back to bring the sound back.'],
  ['Select a part', 'Drag across a waveform or the pictures of a video. On a touch screen, use the [ and ] buttons to start and end at the playhead.'],
  ['Video', 'A video keeps its own sound, so they stay in sync. Use Detach sound in the Clip panel to edit the sound by itself. Pictures on a higher track cover the ones below.'],
  ['Picture', 'Click a picture in the preview, then drag it to move it, a corner to resize it, or the round arrow to turn it. Crop, mirror and fill the canvas in the Clip panel.'],
  ['Text', 'Add it from the Text tools, then change the words, typeface and colors in the Clip panel. Drag it in the preview. Text tracks are always in front.'],
  ['Visualizer', 'Choose a design in the Visualizer workspace. It is a clip like any other, so you can cut, move and layer it. Click it to change its colors and how it reacts.'],
  ['Volume over time', 'Press the diamond next to Volume in the Clip panel, move the playhead and change the volume. Drag the points on the clip, or double-click one to remove it.'],
  ['Music under speech', 'Lower music under speech turns the music down wherever someone talks. It sets volume points, which you can change.'],
  ['Movement', 'Press the diamond next to a value to set a keyframe, move the playhead, and change the value. The picture moves from one to the other.'],
  ['Transitions', 'Select the second of two neighbouring clips and choose one under Transitions. Longer overlaps make longer transitions.'],
  ['Freeze', 'Holds the picture under the playhead for 3 seconds. Drag its edges to change that.'],
  ['Remove a part', 'Select it, then press Delete. What follows moves up. Use Silence to keep the time empty.'],
  ['Fade', 'Drag the round dots at the top corners of a clip.'],
  ['Tracks', 'Add a track below the others, then drag clips between them. New and pasted clips go to the track you clicked last, if it is the right kind.'],
  ['Mix', 'The eye hides the picture of a track, M mutes its sound, S plays it alone, and the lock protects it. Double-click a slider to reset it.'],
  ['Record', 'Press the red dot. The recording starts at the playhead and goes on the current track, or on a new one if there is sound in the way.'],
  ['Effects', 'Add them to a track or to the whole mix in the Effects panel. Add them while playing to hear the difference.'],
  ['Snap', 'The magnet makes clips stick to the time grid while you drag.'],
  ['Crossfade', 'Drag one clip over the end of another. Their sounds blend, and the pictures use the transition you choose.'],
] as const;

const KEYS = [
  ['Space', 'Play or pause'],
  ['R', 'Record, or stop and save'],
  ['S', 'Split at the playhead'],
  ['Ctrl+Z, Ctrl+Y', 'Undo, redo'],
  ['Ctrl+X, C, V', 'Cut, copy, paste'],
  ['Ctrl+D', 'Duplicate'],
  ['Delete', 'Delete and close the gap'],
  ['Ctrl+A, Esc', 'Select everything, nothing'],
  ['[ and ]', 'Start or end the selection at the playhead'],
  ['← and →', 'Move 1 second, 5 with Shift'],
  [', and .', 'Go one frame back or forward'],
  ['Home, End', 'Go to the start or end'],
  ['+ and −', 'Zoom'],
] as const;

export function EditingGuide() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Tip label="How to edit, and all shortcuts">
        <button ref={button} type="button" aria-label="Editing guide" className={buttonClass('ghost', 'icon')} onClick={() => setOpen(true)}>
          <CircleHelp size={16} aria-hidden="true" />
        </button>
      </Tip>
      <Modal wide open={open} onOpenChange={setOpen} title="Editing guide" returnFocus={button}>
        <p className="text-muted">Your original files are never changed, and every edit can be undone until you close or reload the project.</p>
        <dl className="mt-4 grid gap-3">
          {STEPS.map(([name, text]) => (
            <div key={name} className="grid gap-x-4 sm:grid-cols-[120px_1fr]">
              <dt className="font-medium">{name}</dt>
              <dd className="text-muted">{text}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-6 mb-2 font-semibold">Keyboard</h3>
        <dl className="grid gap-1.5">
          {KEYS.map(([key, text]) => (
            <div key={key} className="grid grid-cols-[130px_1fr] gap-x-4">
              <dt className="tabular-nums">{key}</dt>
              <dd className="text-muted">{text}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className={buttonClass('primary', 'md', 'mt-6')} onClick={() => setOpen(false)}>
          Close
        </button>
      </Modal>
    </>
  );
}
