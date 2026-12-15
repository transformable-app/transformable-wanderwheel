import React, { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { CloudOff, RefreshCw, X } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { useTrip } from '@/lib/TripContext'

export function OfflineBanner() {
  const { colors } = useTheme()
  const { isDemo, isOffline, isSyncing, pendingSyncCount, lastSyncedAt, refresh } = useTrip()
  const [dismissed, setDismissed] = useState(false)

  // Reset dismissal if we come back online or new items are queued
  React.useEffect(() => {
    if (!isOffline && pendingSyncCount === 0) {
      setDismissed(false)
    }
  }, [isOffline, pendingSyncCount])

  if (isDemo || dismissed || (!isOffline && pendingSyncCount === 0)) {
    return null
  }

  const syncedLabel = lastSyncedAt
    ? ` Last synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
    : ''

  const queueLabel =
    pendingSyncCount > 0 ? ` ${pendingSyncCount} update${pendingSyncCount === 1 ? '' : 's'} queued to sync.` : ''

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: colors.surface, borderColor: colors.rust },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.stopBg }]}>
        <CloudOff size={16} color={colors.rust} />
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.body }]}>
          {isOffline ? "You're offline" : 'Pending offline updates'}
        </Text>
        <Text style={[styles.subtitle, { color: colors.dim, fontFamily: fonts.body }]}>
          {isOffline
            ? `Showing cached trip data — browsing days and location logging still work.${queueLabel}${syncedLabel}`
            : `${queueLabel.trim()}${syncedLabel}`}
        </Text>
      </View>
      <View style={styles.actions}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Retry sync"
          disabled={isSyncing}
          onPress={() => void refresh()}
          style={[styles.retryBtn, { borderColor: colors.rule }]}
        >
          <RefreshCw size={13} color={isSyncing ? colors.dim : colors.rust} />
          <Text
            style={[
              styles.retryText,
              { color: isSyncing ? colors.dim : colors.rust, fontFamily: fonts.body },
            ]}
          >
            {isSyncing ? 'Syncing' : 'Retry'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Dismiss offline notification"
          onPress={() => setDismissed(true)}
          style={styles.dismissBtn}
        >
          <X size={14} color={colors.dim} />
        </TouchableOpacity>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 11,
    lineHeight: 15,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  retryText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dismissBtn: {
    padding: 4,
  },
})
