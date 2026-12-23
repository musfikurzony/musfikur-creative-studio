import { ArrowDown, ArrowUp, ChevronDown, Plus, Power, Trash2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useId, useState } from 'react';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { Tip } from '@/components/ui/Tip';
import { ValueSlider } from '@/components/ui/ValueSlider';
import { EFFECTS, findEffect, resolveParams } from '@/core/dsp/registry';
import type { EffectDefinition } from '@/core/dsp/types';
import type { Project } from '@/core/project/schema';
import { addEffect, effectsOn, MASTER, moveEffect, removeEffect, updateEffect, type Effect } from '@/core/timeline/effects';
import { findTrack } from '@/core/timeline/tracks';
import { applyEdit } from '@/features/timeline/editCommands';
import { useEditorStore } from '@/stores/editorStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { formatParam } from './formatParam';
import { LearnNoise } from './LearnNoise';

const GROUPS = ['Tone', 'Level', 'Space', 'Repair'] as const;

/** The effects of the current track or of the whole mix. */
export function EffectsPanel({ project }: { project: Project }) {
  const [onMaster, setOnMaster] = useState(false);
  const trackId = useEditorStore((state) => state.trackId);
  const track = findTrack(project, trackId);
  if (!track) return null;
  const targetId = onMaster ? MASTER : track.id;
  const effects = effectsOn(project, targetId);
  return (
    <section aria-label="Effects" className="mb-5 border-b border-line pb-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Effects</h2>
        <AddEffect onAdd={(type) => void applyEdit(project.id, 'Add effect', (p) => addEffect(p, targetId, type))} />
      </div>
      <div role="group" aria-label="Effects apply to" className="mb-3 grid grid-cols-2 rounded-md border border-line p-0.5 text-[13px]">
        {[false, true].map((master) => (
          <button
            key={String(master)}
            type="button"
            aria-pressed={onMaster === master}
            className="h-7 truncate rounded-sm px-2 text-muted aria-pressed:bg-line aria-pressed:text-ink pointer-coarse:h-10"
            onClick={() => setOnMaster(master)}
          >
            {master ? 'Whole mix' : track.name}
          </button>
        ))}
      </div>
      {effects.length === 0 && <p className="text-[13px] text-muted">No effects yet. They run from top to bottom, and you hear changes while playing.</p>}
      <ul className="grid grid-cols-1 gap-2">
        {effects.map((effect, index) => (
          <EffectCard key={effect.id} project={project} effect={effect} isFirst={index === 0} isLast={index === effects.length - 1} />
        ))}
      </ul>
    </section>
  );
}

function AddEffect({ onAdd }: { onAdd(type: string): void }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={buttonClass('secondary', 'md', 'h-8 gap-1.5 px-2.5')}>
        <Plus size={15} aria-hidden="true" /> Add effect
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="z-40 max-h-(--radix-dropdown-menu-content-available-height) w-72 overflow-y-auto rounded-md border border-line-strong/60 bg-raised p-1 shadow-xl"
        >
          {GROUPS.map((group) => (
            <DropdownMenu.Group key={group}>
              <DropdownMenu.Label className="px-2.5 pt-2 pb-1 text-[12px] text-muted">{group}</DropdownMenu.Label>
              {EFFECTS.filter((effect) => effect.group === group).map(({ type, label, hint }) => (
                <DropdownMenu.Item
                  key={type}
                  aria-label={label}
                  onSelect={() => onAdd(type)}
                  className="cursor-pointer rounded-sm px-2.5 py-1.5 leading-snug outline-none data-highlighted:bg-line"
                >
                  {label}
                  <span className="block text-[12px] text-muted">{hint}</span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Group>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function EffectCard({ project, effect, isFirst, isLast }: { project: Project; effect: Effect; isFirst: boolean; isLast: boolean }) {
  const [open, setOpen] = useState(true);
  const panelId = useId();
  const definition = findEffect(effect.type);
  const label = definition?.label ?? 'Unknown effect';
  const apply = (name: string, recipe: Parameters<typeof applyEdit>[2]) => void applyEdit(project.id, name, recipe);
  return (
    <li className={cx('rounded-md border border-line bg-raised/50', !effect.enabled && 'text-muted')}>
      <div className="flex items-center gap-1 p-1">
        <Tip label={effect.enabled ? 'Turn off' : 'Turn on'}>
          <button
            type="button"
            aria-label={`${label} on`}
            aria-pressed={effect.enabled}
            className={buttonClass('ghost', 'icon', 'aria-pressed:text-audio')}
            onClick={() => apply('Switch effect', (p) => updateEffect(p, effect.id, { enabled: !effect.enabled }))}
          >
            <Power size={15} aria-hidden="true" />
          </button>
        </Tip>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          className="flex h-8 min-w-0 flex-1 items-center gap-1.5 text-left font-medium pointer-coarse:h-11"
          onClick={() => setOpen(!open)}
        >
          <span className="truncate">{label}</span>
          <ChevronDown size={14} aria-hidden="true" className={cx('shrink-0 text-muted', !open && '-rotate-90')} />
        </button>
        <ActionMenu
          label={`Actions for ${label}`}
          actions={[
            ...(isFirst ? [] : [{ label: 'Move up', icon: ArrowUp, onSelect: () => apply('Move effect', (p) => moveEffect(p, effect.id, -1)) }]),
            ...(isLast ? [] : [{ label: 'Move down', icon: ArrowDown, onSelect: () => apply('Move effect', (p) => moveEffect(p, effect.id, 1)) }]),
            { label: 'Remove effect', icon: Trash2, danger: true, onSelect: () => apply('Remove effect', (p) => removeEffect(p, effect.id)) },
          ]}
        />
      </div>
      {open && (
        <div id={panelId} className="border-t border-line px-3 pt-2.5 pb-1.5">
          {definition ? (
            <>
              <EffectSliders project={project} effect={effect} definition={definition} />
              {definition.type === 'noise-reduction' && <LearnNoise project={project} effect={effect} />}
            </>
          ) : (
            <p className="pb-1 text-[13px] text-muted">Made with a newer version of the app. It is kept, but not heard.</p>
          )}
        </div>
      )}
    </li>
  );
}

function EffectSliders({ project, effect, definition }: { project: Project; effect: Effect; definition: EffectDefinition }) {
  const values = resolveParams(definition, effect.params);
  const preview = (key: string, value: number) =>
    usePlaybackStore.getState().setEffects(
      project.effects.map((e) => (e.id === effect.id ? { ...e, params: { ...e.params, [key]: value } } : e)),
      project.tracks,
    );
  return definition.params.map((spec) => (
    <ValueSlider
      key={spec.key}
      label={spec.label}
      value={values[spec.key] ?? spec.initial}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      initial={spec.initial}
      log={spec.scale === 'log'}
      format={(value) => formatParam(spec, value)}
      onPreview={(value) => preview(spec.key, value)}
      onCommit={(value) => applyEdit(project.id, definition.label, (p) => updateEffect(p, effect.id, { params: { [spec.key]: value } }))}
    />
  ));
}
