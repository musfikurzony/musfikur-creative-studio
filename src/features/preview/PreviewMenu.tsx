import { Check, SlidersHorizontal } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { buttonClass } from '@/components/ui/buttonStyles';
import { notify } from '@/stores/notificationStore';
import { errorMessage } from '@/stores/errorMessage';
import { useSmallCopyStore } from '@/stores/smallCopyStore';
import { PREVIEW_QUALITIES, useUiStore, type PreviewQuality } from '@/stores/uiStore';

const LABELS: Record<PreviewQuality, string> = { full: 'Full', half: 'Half', quarter: 'Quarter' };
const itemClass = 'relative flex min-h-9 cursor-pointer items-center rounded-sm py-1.5 pr-3 pl-8 outline-none data-highlighted:bg-line pointer-coarse:min-h-11';

/** How sharp the preview is. None of this changes what is exported. */
export function PreviewMenu() {
  const { previewQuality, setPreviewQuality, smallCopies, setSmallCopies } = useUiStore();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label="Preview quality" title="Preview quality" className={buttonClass('ghost', 'icon', previewQuality === 'full' ? '' : 'text-video')}>
        <SlidersHorizontal size={16} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="center" sideOffset={4} className="z-40 w-72 max-w-[calc(100vw-1rem)] rounded-md border border-line-strong/60 bg-raised p-1 text-[13px] shadow-xl">
          <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-muted">Sharpness of the preview. Lower is faster.</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={previewQuality} onValueChange={(value) => setPreviewQuality(value as PreviewQuality)}>
            {PREVIEW_QUALITIES.map((quality) => (
              <DropdownMenu.RadioItem key={quality} value={quality} className={itemClass}>
                <Mark /> {LABELS[quality]}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.CheckboxItem
            checked={smallCopies}
            className={itemClass}
            onCheckedChange={(on) => {
              setSmallCopies(on);
              if (!on) useSmallCopyStore.getState().removeAll().catch((error: unknown) => notify({ tone: 'error', title: 'The smaller copies weren’t removed', detail: errorMessage(error) }));
            }}
          >
            <Mark />
            <span>
              Smaller copies of large videos
              <span className="block text-muted">Made in the background, so that 4K plays smoothly. Turning this off deletes them.</span>
            </span>
          </DropdownMenu.CheckboxItem>
          <p className="px-2.5 pt-1.5 pb-1 text-muted">Exports always use your original files.</p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const Mark = () => (
  <DropdownMenu.ItemIndicator className="absolute left-2.5">
    <Check size={14} aria-hidden="true" />
  </DropdownMenu.ItemIndicator>
);
