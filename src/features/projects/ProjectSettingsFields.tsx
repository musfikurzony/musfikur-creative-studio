import { useState } from 'react';
import { Field, NumberField } from '@/components/ui/Field';
import { CANVAS_PRESETS, FRAME_RATES, SAMPLE_RATES, frameRateLabel, presetForCanvas } from '@/core/project/presets';
import { MAX_CANVAS, MIN_CANVAS, type ProjectSettings } from '@/core/project/schema';

const rateKey = ({ num, den }: ProjectSettings['frameRate']) => `${num}/${den}`;

function validateSide(value: number): string | undefined {
  if (!Number.isInteger(value)) return 'Enter a whole number.';
  if (value < MIN_CANVAS || value > MAX_CANVAS) return `Use ${MIN_CANVAS} to ${MAX_CANVAS}.`;
  return value % 2 ? 'Use an even number. Video formats need it.' : undefined;
}

interface Props {
  settings: ProjectSettings;
  onChange(settings: ProjectSettings): void;
}

export function ProjectSettingsFields({ settings, onChange }: Props) {
  const { canvas, frameRate, sampleRate } = settings;
  const preset = presetForCanvas(canvas);
  const [customChosen, setCustomChosen] = useState(false);
  const custom = customChosen || !preset;

  return (
    <div className="grid gap-4">
      <Field label="Canvas">
        {(props) => (
          <select
            {...props}
            className="field"
            value={custom ? 'custom' : preset.id}
            onChange={(event) => {
              const next = CANVAS_PRESETS.find((p) => p.id === event.target.value);
              setCustomChosen(!next);
              if (next) onChange({ ...settings, canvas: { width: next.width, height: next.height } });
            }}
          >
            {CANVAS_PRESETS.map(({ id, label, width, height }) => (
              <option key={id} value={id}>
                {label}, {width} × {height}
              </option>
            ))}
            <option value="custom">Custom size</option>
          </select>
        )}
      </Field>
      {custom && (
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Width (px)"
            value={canvas.width}
            validate={validateSide}
            onCommit={(width) => onChange({ ...settings, canvas: { ...canvas, width } })}
          />
          <NumberField
            label="Height (px)"
            value={canvas.height}
            validate={validateSide}
            onCommit={(height) => onChange({ ...settings, canvas: { ...canvas, height } })}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Frame rate">
          {(props) => (
            <select
              {...props}
              className="field"
              value={rateKey(frameRate)}
              onChange={(event) => {
                const next = FRAME_RATES.find((rate) => rateKey(rate) === event.target.value);
                if (next) onChange({ ...settings, frameRate: { num: next.num, den: next.den } });
              }}
            >
              {!FRAME_RATES.some((rate) => rateKey(rate) === rateKey(frameRate)) && (
                <option value={rateKey(frameRate)}>{frameRateLabel(frameRate)}</option>
              )}
              {FRAME_RATES.map((rate) => (
                <option key={rateKey(rate)} value={rateKey(rate)}>
                  {rate.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Audio sample rate">
          {(props) => (
            <select
              {...props}
              className="field"
              value={sampleRate}
              onChange={(event) => onChange({ ...settings, sampleRate: Number(event.target.value) })}
            >
              {!SAMPLE_RATES.some((rate) => rate.value === sampleRate) && (
                <option value={sampleRate}>{sampleRate / 1000} kHz</option>
              )}
              {SAMPLE_RATES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
    </div>
  );
}
