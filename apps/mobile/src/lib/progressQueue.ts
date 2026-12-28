import AsyncStorage from '@react-native-async-storage/async-storage'
import { uuid } from 'expo-modules-core'
import { createProgressQueue } from './progressQueueCore'

export type { ProgressMutation, ProgressQueueState, ProgressTaskConfig } from './progressQueueCore'
export { createProgressQueue } from './progressQueueCore'

export const progressQueue = createProgressQueue(AsyncStorage, () => uuid.v4())
