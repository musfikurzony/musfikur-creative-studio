import { FolderMinus, FolderPlus, Info, Plus, Replace, Trash2, TriangleAlert } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ActionMenu, type MenuAction } from '@/components/ui/ActionMenu';
import { buttonClass } from '@/components/ui/buttonStyles';
import type { MediaItem } from '@/core/media/schema';
import type { Project } from '@/core/project/schema';
import { addToEnd } from '@/features/timeline/addFiles';
import { workspacePath } from '@/features/workspaces/registry';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';
import { DeleteMediaDialog } from './DeleteMediaDialog';
import { describeMedia } from './formatMedia';
import { replaceMedia } from './importMedia';
import { MediaDetailsDialog } from './MediaDetailsDialog';
import { MediaThumbnail, MissingThumbnail } from './MediaThumbnail';

async function changeProject(change: Promise<void>, failure: string) {
  try {
    await change;
  } catch (error) {
    notify({ tone: 'error', title: failure, detail: errorMessage(error) });
  }
}

const removeFrom = (project: Project, assetId: string): MenuAction => ({
  label: 'Remove from project',
  icon: FolderMinus,
  onSelect: () =>
    void changeProject(useProjectStore.getState().removeMedia(project.id, assetId), 'The file wasn’t removed from the project'),
});

export function MediaCard({ item, project }: { item: MediaItem; project: Project | undefined }) {
  const [dialog, setDialog] = useState<'details' | 'delete'>();
  const menu = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const close = () => setDialog(undefined);
  const inProject = project?.assets.some((asset) => asset.id === item.id);

  const actions: MenuAction[] = [{ label: 'Details', icon: Info, onSelect: () => setDialog('details') }];
  if (project && inProject) actions.push(removeFrom(project, item.id));
  if (project && !inProject) {
    actions.push({
      label: 'Add to project',
      icon: FolderPlus,
      onSelect: () =>
        void changeProject(useProjectStore.getState().addMedia(project.id, [item]), 'The file wasn’t added to the project'),
    });
  }
  actions.push({ label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDialog('delete') });

  const putOnTimeline = async () => {
    if (!project) return;
    if (!inProject) await changeProject(useProjectStore.getState().addMedia(project.id, [item]), 'The file wasn’t added to the project');
    // There the user sees it and can go on.
    if (await addToEnd(project.id, item, false)) await navigate(workspacePath(item.kind === 'audio' ? 'audio' : 'video', project.id));
  };

  return (
    <Card
      thumbnail={<MediaThumbnail id={item.id} kind={item.kind} />}
      title={
        <button type="button" title={item.name} className="block w-full truncate text-left after:absolute after:inset-0 after:rounded-lg" onClick={() => setDialog('details')}>
          {item.name}
        </button>
      }
      menu={<ActionMenu ref={menu} label={`Actions for ${item.name}`} actions={actions} />}
    >
      <p className="text-[13px] text-muted tabular-nums">{describeMedia(item)}</p>
      {!item.decodable && (
        <p className="mt-1 flex gap-1.5 text-[13px] text-danger">
          <TriangleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0" /> Can’t be fully decoded in this browser
        </p>
      )}
      {project && (
        <button type="button" aria-label={`Add ${item.name} to the timeline`} className={buttonClass('secondary', 'md', 'relative mt-2 h-8 px-2.5')} onClick={() => void putOnTimeline()}>
          <Plus size={15} aria-hidden="true" /> Add to timeline
        </button>
      )}
      {dialog === 'details' && <MediaDetailsDialog item={item} onClose={close} returnFocus={menu} />}
      {dialog === 'delete' && <DeleteMediaDialog item={item} onClose={close} returnFocus={menu} />}
    </Card>
  );
}

/** A file the project refers to that is no longer in the library. */
export function MissingMediaCard({ asset, project }: { asset: Project['assets'][number]; project: Project }) {
  const picker = useRef<HTMLInputElement>(null);
  const replace: MenuAction = { label: 'Replace file', icon: Replace, onSelect: () => picker.current?.click() };
  return (
    <Card
      thumbnail={<MissingThumbnail />}
      title={<span className="block truncate">{asset.name}</span>}
      menu={<ActionMenu label={`Actions for ${asset.name}`} actions={[replace, removeFrom(project, asset.id)]} />}
    >
      <p className="text-[13px] text-danger">Missing from this device</p>
      <input
        ref={picker}
        type="file"
        hidden
        data-testid={`replace-${asset.name}`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void replaceMedia(file, project.id, asset.id);
          event.target.value = '';
        }}
      />
    </Card>
  );
}

function Card({ thumbnail, title, menu, children }: { thumbnail: ReactNode; title: ReactNode; menu: ReactNode; children: ReactNode }) {
  return (
    <li className="group relative rounded-lg border border-line bg-surface transition-colors hover:border-line-strong">
      <div className="grid h-32 place-items-center overflow-hidden rounded-t-lg bg-[#141516]">{thumbnail}</div>
      <div className="flex items-start gap-1 py-2.5 pr-1.5 pl-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="font-medium">{title}</h2>
          {children}
        </div>
        <div className="relative">{menu}</div>
      </div>
    </li>
  );
}
