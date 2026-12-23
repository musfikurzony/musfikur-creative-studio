/// <reference lib="webworker" />
import { exportMix, type ExportJob, type ExportResult } from './exportMix';
import { serveJob } from './workerJob';

serveJob<ExportJob, ExportResult>(exportMix);
