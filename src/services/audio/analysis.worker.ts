/// <reference lib="webworker" />
import { analyzeMix, type MixJob, type MixReport } from './analyzeMix';
import { serveJob } from './workerJob';

serveJob<MixJob, MixReport>(analyzeMix);
