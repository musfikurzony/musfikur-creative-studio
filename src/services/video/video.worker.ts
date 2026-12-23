/// <reference lib="webworker" />
import { serveJob } from '../audio/workerJob';
import { exportVideo, type VideoJob, type VideoResult } from './exportVideo';

serveJob<VideoJob, VideoResult>(exportVideo);
