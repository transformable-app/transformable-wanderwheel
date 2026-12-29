import React from 'react'
import { Alert, Linking, Platform, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { Play } from 'lucide-react-native'

export function MediaVideo({ url, poster, active }: { url: string; poster?: string; active: boolean }) {
  if (Platform.OS === 'web') {
    return active
      ? React.createElement('video', {
          src: url,
          poster,
          controls: true,
          playsInline: true,
          style: { width: '100%', maxHeight: '78%', objectFit: 'contain' },
        })
      : null
  }
  // The app ships no native video module, so hand playback to the system.
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Play video"
      onPress={() =>
        Linking.openURL(url).catch(() =>
          Alert.alert('Video unavailable', 'This video could not be opened.'),
        )
      }
      style={styles.play}
    >
      <Play size={36} color="#ffffff" />
      <Text style={styles.label}>Play video</Text>
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  play: { alignItems: 'center', gap: 12, padding: 24 },
  label: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
})
