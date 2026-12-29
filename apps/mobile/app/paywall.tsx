import React from 'react'
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { router } from 'expo-router'
import { ArrowLeft } from 'lucide-react-native'
import { useTheme } from '@/theme/ThemeProvider'
import { fonts } from '@/theme/tokens'
import { ownsWanderwheelPro, PRICING_PLANS, type PaidPlanId } from '@web/lib/wanderwheel/pricing'
import { useSession } from '@/auth/AuthProvider'
import { useTrip } from '@/lib/TripContext'
import { useBilling } from '@/lib/BillingProvider'

export default function PaywallScreen() {
  const { colors } = useTheme()
  const { session, isDemoMode } = useSession()
  const { isOffline } = useTrip()
  const billing = useBilling()

  const isLifetime = session?.entitlements?.tier === 'lifetime'
  const isPro = ownsWanderwheelPro(session)

  function isPlanOwned(planId: PaidPlanId): boolean {
    if (isLifetime) return true
    if (isPro && planId !== 'lifetime') return true
    return false
  }

  function purchaseLabel(plan: (typeof PRICING_PLANS)[number] & { id: PaidPlanId }, owned: boolean, storePrice?: string) {
    if (owned) {
      return isLifetime ? 'Included in Lifetime' : 'Active plan'
    }
    if (!storePrice) return 'Unavailable in store'
    if (plan.id === 'lifetime') return `Upgrade to Lifetime · ${storePrice}`
    if (plan.id === 'monthly') return `Choose Monthly · ${storePrice}`
    return `Choose ${plan.name} · ${storePrice}`
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.paper }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={16} color={colors.ink} />
          <Text style={[styles.backText, { color: colors.ink, fontFamily: fonts.body }]}>Close</Text>
        </TouchableOpacity>

        <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.display }]}>
          Plan more trips
        </Text>
        <Text style={[styles.subtitle, { color: colors.dim, fontFamily: fonts.body }]}>
          Plan your first trip for free and follow shared trips. Upgrade for unlimited trips, AI route
          planning, photo and video uploads, and mobile sync.
        </Text>

        {isLifetime && (
          <View style={[styles.statusBox, { backgroundColor: colors.surface, borderColor: colors.rust }]}>
            <Text style={[styles.statusTitle, { color: colors.ink, fontFamily: fonts.body }]}>
              Wanderwheel Lifetime active
            </Text>
            <Text style={[styles.statusBody, { color: colors.dim, fontFamily: fonts.body }]}>
              All Pro features are unlocked on your account across web and mobile.
            </Text>
          </View>
        )}

        {!isLifetime && isPro && (
          <View style={[styles.statusBox, { backgroundColor: colors.surface, borderColor: colors.rust }]}>
            <Text style={[styles.statusTitle, { color: colors.ink, fontFamily: fonts.body }]}>
              Wanderwheel Pro active
            </Text>
            <Text style={[styles.statusBody, { color: colors.dim, fontFamily: fonts.body }]}>
              Unlimited trips are unlocked. You can upgrade to Lifetime below anytime.
            </Text>
          </View>
        )}

        {billing?.waiting && (
          <View
            style={[
              styles.statusBox,
              { backgroundColor: colors.surface, borderColor: colors.rule },
            ]}
          >
            <Text style={[styles.statusBody, { color: colors.dim, fontFamily: fonts.body }]}>
              Purchase details are unavailable for this account. Refresh to check again.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={billing.busy || isOffline}
              onPress={() => void billing.refreshAccess()}
              style={[
                styles.secondaryBtn,
                { borderColor: colors.ink, opacity: billing.busy || isOffline ? 0.5 : 1 },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                Refresh purchase details
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {PRICING_PLANS.filter((p): p is (typeof PRICING_PLANS)[number] & { id: PaidPlanId } => p.id !== 'free').map(
          (plan) => {
            const owned = isPlanOwned(plan.id)
            const storePrice = billing?.prices[plan.id]
            const canPurchase = Boolean(
              billing &&
                !billing.waiting &&
                !billing.busy &&
                !billing.pending &&
                !isOffline &&
                !owned &&
                storePrice,
            )
            const cardInk = plan.highlight ? colors.ink : colors.ink
            const cardDim = plan.highlight ? colors.dim : colors.dim
            const cardBg = plan.highlight ? colors.surface : colors.surface
            const cardBorder = plan.highlight ? colors.rust : colors.rule

            return (
              <View
                key={plan.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: cardBg,
                    borderColor: cardBorder,
                  },
                ]}
              >
                <View style={styles.row}>
                  <Text
                    style={[
                      styles.planName,
                      { color: cardInk, fontFamily: fonts.body },
                    ]}
                  >
                    {plan.name}
                  </Text>
                  {plan.badge && (
                    <View style={[styles.badge, { backgroundColor: colors.rust }]}>
                      <Text style={[styles.badgeText, { color: '#ffffff', fontFamily: fonts.body }]}>
                        {plan.badge}
                      </Text>
                    </View>
                  )}
                </View>
                <Text
                  style={[
                    styles.price,
                    {
                      fontFamily: fonts.display,
                      color: cardInk,
                    },
                  ]}
                >
                  {storePrice ?? plan.priceLabel}{' '}
                  <Text style={[styles.cadence, { fontFamily: fonts.body }]}>{plan.cadenceLabel}</Text>
                </Text>
                <Text style={[styles.summary, { color: cardDim, fontFamily: fonts.body }]}>
                  {plan.summary}
                </Text>
                <View style={styles.featureList}>
                  {plan.features.map((feature) => (
                    <Text
                      key={feature}
                      style={[styles.featureItem, { color: cardDim, fontFamily: fonts.body }]}
                    >
                      · {feature}
                    </Text>
                  ))}
                </View>
                {billing && !billing.waiting && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!canPurchase}
                    onPress={() => billing.purchase(plan.id)}
                    style={[
                      styles.buyBtn,
                      {
                        backgroundColor: colors.rust,
                        opacity: canPurchase ? 1 : 0.45,
                      },
                    ]}
                  >
                    <Text style={[styles.buyBtnText, { color: '#ffffff', fontFamily: fonts.body }]}>
                      {purchaseLabel(plan, owned, storePrice)}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )
          },
        )}

        {billing ? (
          <View style={styles.actions}>
            {billing.pending && (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={billing.busy || isOffline}
                onPress={() => void billing.refreshAccess()}
                style={[
                  styles.secondaryBtn,
                  { borderColor: colors.ink, opacity: billing.busy || isOffline ? 0.5 : 1 },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.ink, fontFamily: fonts.body }]}>
                  Refresh access
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={billing.busy || isOffline}
              onPress={() => billing.restore()}
              style={[
                styles.restoreBtn,
                { opacity: billing.busy || isOffline ? 0.5 : 1 },
              ]}
            >
              <Text style={[styles.restoreText, { color: colors.rust, fontFamily: fonts.body }]}>
                Restore purchases
              </Text>
            </TouchableOpacity>
            {(billing.message || billing.busy) && (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.statusBody, { color: colors.dim, fontFamily: fonts.body }]}
              >
                {billing.message || 'Contacting store…'}
              </Text>
            )}
          </View>
        ) : (
          <Text style={[styles.statusBody, { color: colors.dim, fontFamily: fonts.body }]}>
            {isDemoMode
              ? 'Sign in to your Wanderwheel account on wanderwheel.formable.app to purchase or restore a plan.'
              : 'In-app purchases are available when signed in to wanderwheel.formable.app in a store build.'}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 14 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 14, fontWeight: '700' },
  title: { fontSize: 34, letterSpacing: -1 },
  subtitle: { fontSize: 15, lineHeight: 22 },
  statusBox: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  statusTitle: { fontSize: 16, fontWeight: '700' },
  statusBody: { fontSize: 14, lineHeight: 20 },
  card: { borderWidth: 1.5, borderRadius: 20, padding: 18, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planName: { fontSize: 18, fontWeight: '700' },
  badge: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  price: { fontSize: 28 },
  cadence: { fontSize: 14, fontWeight: '400' },
  summary: { fontSize: 14 },
  featureList: { gap: 4, marginTop: 2 },
  featureItem: { fontSize: 13, lineHeight: 18 },
  buyBtn: {
    borderRadius: 40,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 6,
  },
  buyBtnText: { fontWeight: '700', fontSize: 14 },
  actions: { gap: 10, alignItems: 'flex-start', paddingVertical: 4 },
  secondaryBtn: {
    borderWidth: 1.5,
    borderRadius: 40,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  secondaryBtnText: { fontWeight: '700', fontSize: 14 },
  restoreBtn: { paddingVertical: 8 },
  restoreText: { fontWeight: '700', fontSize: 14 },
})