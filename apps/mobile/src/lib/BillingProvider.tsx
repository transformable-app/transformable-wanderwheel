import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'
import { AppState, Platform } from 'react-native'
import type { PurchasesPackage } from 'react-native-purchases'
import { PAID_PLAN_IDS, type PaidPlanId } from '@web/lib/wanderwheel/pricing'
import { proEntitlement } from '@web/lib/wanderwheel/revenuecat'
import { useSession } from '@/auth/AuthProvider'
import { sessionGeneration } from '@/auth/sessionGeneration'
import { useServer } from '@/config/ServerProvider'
import { createApiClient } from './api'
import { useTrip } from './TripContext'
import { storeCheckout } from './storeCheckout'

const platformKey =
  Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim()
    : Platform.OS === 'android'
      ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY?.trim()
      : undefined
const testStoreKey = process.env.EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY?.trim()
const key = (() => {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return undefined
  if (__DEV__ && testStoreKey?.startsWith('test_')) return testStoreKey
  if (!__DEV__ && platformKey?.startsWith('test_')) return undefined
  return platformKey
})()
const billingOrigin = process.env.EXPO_PUBLIC_REVENUECAT_ORIGIN || 'https://wanderwheel.formable.app'
const sdk = () =>
  (require('react-native-purchases') as typeof import('react-native-purchases')).default

// The native SDK is a singleton. Finish any store sheet before switching its identity.
let queue = Promise.resolve()
function serial<T>(work: () => Promise<T>) {
  const result = queue.then(work)
  queue = result.then(
    () => {},
    () => {},
  )
  return result
}

type BillingState = {
  message?: string
  busy?: boolean
  pending?: boolean
  pendingPlan?: PaidPlanId
}

export type BillingContextValue = {
  waiting: boolean
  prices: Partial<Record<PaidPlanId, string>>
  message?: string
  busy?: boolean
  pending?: boolean
  purchase: (plan: PaidPlanId) => void
  restore: () => void
  refreshAccess: () => Promise<void>
}

const Context = createContext<BillingContextValue | null>(null)

export function BillingProvider({ children }: PropsWithChildren) {
  const { session, token, isDemoMode, refresh } = useSession()
  const { refresh: refreshTrip } = useTrip()
  const { origin } = useServer()
  const eligible = Boolean(key && origin === billingOrigin && !isDemoMode && token && session?.id)
  const account = eligible ? session?.revenuecatId : undefined
  const products = session?.billingProducts
  const hasProducts = Boolean(products && PAID_PLAN_IDS.some((plan) => products[plan]?.length))
  const waiting = eligible && (!account || !hasProducts)
  const productSignature = products
    ? PAID_PLAN_IDS.map((plan) => `${plan}:${(products[plan] ?? []).join(',')}`).join('|')
    : ''

  const [state, setState] = useState<BillingState>({})
  const [packages, setPackages] = useState<Partial<Record<PaidPlanId, PurchasesPackage>>>({})
  const locked = useRef(false)

  useEffect(() => {
    let active = true
    setPackages({})
    setState({})
    if (!account || !key || waiting) return
    void serial(async () => {
      if (!active) return
      const purchases = sdk()
      if (!(await purchases.isConfigured())) {
        purchases.configure({ apiKey: key, appUserID: account })
      } else if ((await purchases.getAppUserID()) !== account) {
        await purchases.logIn(account)
      }
      const currentOffering = (await purchases.getOfferings()).current
      if (!active) return
      const candidates: Record<PaidPlanId, PurchasesPackage | null | undefined> = {
        monthly: currentOffering?.monthly,
        annual: currentOffering?.annual,
        lifetime: currentOffering?.lifetime,
      }
      const next: Partial<Record<PaidPlanId, PurchasesPackage>> = {}
      for (const plan of PAID_PLAN_IDS) {
        const candidate = candidates[plan]
        if (candidate && products?.[plan]?.includes(candidate.product.identifier)) {
          next[plan] = candidate
        }
      }
      if (!Object.keys(next).length) throw new Error('No approved store packages available')
      setPackages(next)
    }).catch(() => {
      if (active) setState({ message: 'Store pricing is unavailable. Try again later.' })
    })
    return () => {
      active = false
      void serial(async () => {
        const purchases = sdk()
        if ((await purchases.isConfigured()) && !(await purchases.isAnonymous())) {
          await purchases.logOut()
        }
      }).catch(() => {})
    }
  }, [account, waiting, productSignature])

  useEffect(() => {
    if (!eligible) return
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active' && !locked.current) void refresh()
    })
    return () => sub.remove()
  }, [eligible, refresh])

  // Older sessions lack the server's billing mapping. Retry briefly during rolling deploys.
  useEffect(() => {
    if (!waiting) return
    const timers = [5000, 20000, 60000].map((delay) =>
      setTimeout(() => {
        if (AppState.currentState === 'active') void refresh()
      }, delay),
    )
    return () => timers.forEach(clearTimeout)
  }, [waiting, refresh])

  useEffect(() => {
    if (!state.pending) return
    const settled =
      session?.entitlements?.tier === 'lifetime' ||
      (state.pendingPlan !== 'lifetime' && Boolean(session?.isPro))
    if (settled) setState({})
  }, [session?.entitlements?.tier, session?.isPro, state.pending, state.pendingPlan])

  async function run(action: { restore: true } | { restore: false; plan: PaidPlanId }) {
    const selectedPack = action.restore ? undefined : packages[action.plan]
    if (!account || !origin || !token || locked.current || (!action.restore && !selectedPack)) return
    locked.current = true
    const generation = sessionGeneration()
    const current = () => generation === sessionGeneration()
    setState({ busy: true })
    let completed = false
    try {
      const client = createApiClient(origin, async () => token)
      const info = await serial(async () => {
        const purchases = sdk()
        const me = await client.me()
        if (!action.restore && !selectedPack) throw new Error('Missing package')
        return storeCheckout(
          purchases,
          account,
          me,
          current,
          action.restore
            ? { restore: true }
            : { restore: false, plan: action.plan, pack: selectedPack! },
        )
      })
      if (!current()) return
      if (!info) {
        await refresh()
        if (current()) setState({})
        return
      }
      completed = true
      const found = Boolean(info.entitlements.active[proEntitlement])
      setState({ busy: true, message: 'Checking account access…' })
      for (const wait of [0, 1000, 2000, 4000]) {
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
        if (!current()) return
        const me = await client.me()
        if (!current()) return
        const confirmed =
          !action.restore && action.plan === 'lifetime'
            ? me.entitlements?.tier === 'lifetime'
            : Boolean(me.isPro)
        if (confirmed) {
          await refresh()
          await refreshTrip().catch(() => {})
          if (current()) setState({})
          return
        }
        if (action.restore && !found) {
          setState({ message: 'No active Wanderwheel purchase was found for this account.' })
          return
        }
      }
      setState({
        pending: true,
        pendingPlan: action.restore ? undefined : action.plan,
        message: 'Waiting for account verification. Refresh before trying again.',
      })
    } catch (error) {
      if (!current()) return
      if (error && typeof error === 'object' && 'userCancelled' in error && error.userCancelled) {
        setState({})
      } else if (
        completed ||
        (error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === sdk().PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR)
      ) {
        setState({
          pending: true,
          pendingPlan: action.restore ? undefined : action.plan,
          message: 'Verification pending. Refresh your account in Account settings.',
        })
      } else {
        setState({
          message: action.restore
            ? 'Could not restore purchases. Try again.'
            : 'Could not complete checkout. Check your connection and try again.',
        })
      }
    } finally {
      locked.current = false
    }
  }

  const prices: Partial<Record<PaidPlanId, string>> = {}
  for (const plan of PAID_PLAN_IDS) {
    const priceString = packages[plan]?.product.priceString
    if (priceString) prices[plan] = priceString
  }

  const value: BillingContextValue | null = eligible
    ? {
        waiting,
        prices,
        message: state.message,
        busy: state.busy,
        pending: state.pending,
        purchase: (plan) => void run({ restore: false, plan }),
        restore: () => void run({ restore: true }),
        refreshAccess: refresh,
      }
    : null

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useBilling() {
  return useContext(Context)
}