import { serveJob } from '../audio/workerJob';
import { lookAtFrames } from './lookAtFrames';

serveJob(lookAtFrames);
