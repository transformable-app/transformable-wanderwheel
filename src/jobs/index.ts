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
import { ingestWanderwheelUtilitiesTask } from './ingestWanderwheelUtilities'
import { ingestWanderwheelLodgingTask } from './ingestWanderwheelLodging'
import { enrichWanderwheelTripTask } from './enrichWanderwheelTrip'
import { advanceWanderwheelProgressTask } from './advanceWanderwheelProgress'
import { processJournalVideosTask } from './processJournalVideos'

export const tasks = [
  processJournalVideosTask,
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
  ingestWanderwheelUtilitiesTask,
  ingestWanderwheelLodgingTask,
  enrichWanderwheelTripTask,
  advanceWanderwheelProgressTask,
]
