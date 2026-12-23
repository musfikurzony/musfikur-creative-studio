import { serveJob } from '../audio/workerJob';
import { makeSmallCopy } from './smallCopy';

serveJob(makeSmallCopy);
