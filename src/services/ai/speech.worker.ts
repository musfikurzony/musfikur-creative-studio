import { serveJob } from '../audio/workerJob';
import { transcribe } from './transcribe';

serveJob(transcribe);
