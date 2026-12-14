import { syncBusinessProfilesTask } from './syncBusinessProfiles'
import { runLinkCheckTask } from './linkChecker'
import { seoScanJob } from './seoScan'
import { processVideoTask, analyzeVideoFrameTask } from './videoProcessing'
import {
  generateNarrationScriptTask,
  generateNarrationAudioTask,
  assembleNarrationAudioTask,
  renderNarratedVideoTask,
} from './videoNarration'
import { ingestWanderwheelEventsTask } from './ingestWanderwheelEvents'
import { ingestWanderwheelTrailsTask } from './ingestWanderwheelTrails'

export const tasks = [
  syncBusinessProfilesTask,
  runLinkCheckTask,
  seoScanJob,
  processVideoTask,
  analyzeVideoFrameTask,
  generateNarrationScriptTask,
  generateNarrationAudioTask,
  assembleNarrationAudioTask,
  renderNarratedVideoTask,
  ingestWanderwheelEventsTask,
  ingestWanderwheelTrailsTask,
]
