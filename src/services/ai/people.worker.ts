import { serveJob } from '../audio/workerJob';
import { findPeople } from './people';

serveJob(findPeople);
