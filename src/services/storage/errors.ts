import { EditError } from '@/core/project/EditError';
import { UnreadableProjectError } from '@/core/project/migrations';

/** A storage failure with a message that can be shown to the user as it is. */
export class StorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'StorageError';
  }
}

export function toStorageError(error: unknown): Error {
  if (error instanceof StorageError || error instanceof UnreadableProjectError || error instanceof EditError) return error;
  const name = error instanceof Error ? error.name : '';
  if (name === 'QuotaExceededError') {
    return new StorageError('This browser is out of storage space. Free up some space and try again.', { cause: error });
  }
  if (name === 'NotReadableError' || name === 'NotFoundError') {
    return new StorageError('The file can’t be read. It may have been moved, changed or deleted.', { cause: error });
  }
  if (name === 'VersionError') {
    return new StorageError('A newer version of the app has been used here. Reload the page to update.', { cause: error });
  }
  return new StorageError(
    'This browser isn’t letting the app store data. Private windows and strict privacy settings can cause this.',
    { cause: error },
  );
}
