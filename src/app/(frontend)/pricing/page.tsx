import type { Metadata } from 'next'
import Link from 'next/link'
import { PRICING_PLANS } from '@/lib/wanderwheel/pricing'

export const metadata: Metadata = {
  title: 'Pricing | Wanderwheel',
  description:
    'Plan your first trip for free. Upgrade anytime for $4.99/mo, $39.99/yr, or $99.99 lifetime.',
}

const btn =
  'inline-flex items-center justify-center gap-2 rounded-full bg-[hsl(var(--primary))] px-6 py-3 text-sm font-bold text-[hsl(var(--primary-foreground))] no-underline transition-opacity hover:opacity-90'
const btnGhost =
  'inline-flex items-center justify-center gap-2 rounded-full border border-[var(--rule)] bg-transparent px-4 py-2.5 text-sm font-semibold text-inherit no-underline transition-colors hover:border-[var(--rust)]'

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; ref?: string; plan?: string }>
}) {
  const { checkout, ref, plan: ownedPlan } = await searchParams
  return (
    <main className="cms-page bg-[var(--paper)] py-12 text-[#2c352b]">
      <div className="mx-auto w-[min(1160px,90%)] space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-6">
          <header className="max-w-2xl space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[var(--dim)]">
              Simple road trip plans
            </p>
            <h1 className="text-4xl sm:text-5xl" style={{ fontFamily: 'JournalDisplay, Georgia, serif' }}>
              Plan more trips at your pace
            </h1>
            <p className="text-base sm:text-lg text-[var(--dim)]">
              Plan your first multi-day trip for free and follow trips shared with you. Upgrade for
              unlimited trips, AI route planning, and mobile sync.
            </p>
          </header>
          <Link href="/" className={btn}>
            Open trip journal
          </Link>
        </div>

        {checkout === 'owned' && (
          <p
            role="status"
            className="rounded-xl border border-[var(--rust)]/25 bg-[var(--hero)] p-4 text-sm font-semibold"
          >
            {ownedPlan === 'lifetime'
              ? 'You already have Wanderwheel Lifetime access.'
              : 'You already have an active Wanderwheel Pro plan.'}
          </p>
        )}

        {checkout === 'unavailable' && (
          <p
            role="alert"
            className="rounded-xl border-2 border-[#8b2d20] bg-[#fff0e8] p-4 text-sm font-semibold text-[#712317]"
          >
            Checkout is temporarily unavailable. Your plan hasn’t changed.
            {ref && /^RC0[1-5]$/.test(ref) && (
              <span className="mt-1 block">Support reference {ref}</span>
            )}
          </p>
        )}

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PRICING_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`flex flex-col rounded-2xl border p-6 ${
                plan.highlight
                  ? 'border-2 border-[var(--rust)] bg-[var(--hero)]'
                  : 'border-[var(--rule)] bg-[var(--surface)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold">{plan.name}</h2>
                {plan.badge && (
                  <span className="rounded-full bg-[#d9ebd5] px-2.5 py-0.5 text-xs font-bold text-[#16392b]">
                    {plan.badge}
                  </span>
                )}
              </div>
              <div
                className="mt-3 text-3xl font-bold"
                style={{ fontFamily: 'JournalDisplay, Georgia, serif' }}
              >
                {plan.priceLabel}
              </div>
              <div className="text-xs text-[var(--dim)]">{plan.cadenceLabel}</div>
              <p className="mt-3 text-sm text-[var(--dim)]">{plan.summary}</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
              <div className="mt-6">
                {plan.id === 'free' ? (
                  <Link className={btnGhost} href="/?signup=free">
                    Start free
                  </Link>
                ) : (
                  <a
                    className={plan.highlight ? btn : btnGhost}
                    href={`/api/wanderwheel/checkout?plan=${plan.id}`}
                  >
                    {plan.id === 'lifetime' ? 'Get Lifetime access' : `Choose ${plan.name}`}
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}