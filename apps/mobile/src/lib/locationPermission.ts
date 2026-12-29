import * as Location from 'expo-location'
import { Alert, Linking } from 'react-native'

export async function requestLocationForAction(reason: string, background = false) {
  const current = background
    ? await Location.getBackgroundPermissionsAsync()
    : await Location.getForegroundPermissionsAsync()
  if (current.granted) return true
  const permission = !current.canAskAgain
    ? current
    : background
      ? await Location.requestBackgroundPermissionsAsync()
      : await Location.requestForegroundPermissionsAsync()
  if (permission.granted) return true
  Alert.alert(
    background ? 'Background location needed' : 'Location needed',
    reason,
    permission.canAskAgain
      ? [{ text: 'OK' }]
      : [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open Settings',
            onPress: () => {
              void Linking.openSettings().catch(() => Alert.alert('Unable to open Settings'))
            },
          },
        ],
  )
  return false
}
