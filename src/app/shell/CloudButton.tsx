import { Cloud, CloudAlert, CloudCheck, CloudOff, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import { useCloudStore } from '@/stores/cloudStore';

const STATES = {
  idle: { icon: Cloud, label: 'Cloud sync' },
  syncing: { icon: RefreshCw, label: 'Cloud sync, syncing' },
  synced: { icon: CloudCheck, label: 'Cloud sync, up to date' },
  offline: { icon: CloudOff, label: 'Cloud sync, offline' },
  error: { icon: CloudAlert, label: 'Cloud sync, needs attention' },
};

/** Leads to the account, and shows how syncing is going. */
export function CloudButton({ className }: { className?: string }) {
  const { user, status } = useCloudStore();
  const { icon: Icon, label } = user ? STATES[status] : { icon: Cloud, label: 'Cloud sync, off' };
  return (
    <Tip label={label}>
      <Link to="/account" aria-label={label} className={buttonClass('ghost', 'icon', className)}>
        <Icon size={17} aria-hidden="true" className={user && status === 'error' ? 'text-danger' : undefined} />
      </Link>
    </Tip>
  );
}
