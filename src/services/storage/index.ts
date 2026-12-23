import { createDatabase } from './database';
import { createIndexedDbProjectRepository } from './indexedDbProjectRepository';
import { createIndexedDbMediaRepository } from './mediaRepository';

/** The app's one database. Tests create their own. */
const database = createDatabase();
export const projectRepository = createIndexedDbProjectRepository(database);
export const mediaRepository = createIndexedDbMediaRepository(database);
