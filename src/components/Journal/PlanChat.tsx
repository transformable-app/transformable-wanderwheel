'use client'
import { useEffect, useRef, useState } from 'react'
import { History, MessageCircle, Send, ChevronDown, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { wanderwheel, MobileError } from '@/lib/wanderwheel/client'
import type { PlanVersion } from '@/lib/wanderwheel/planChat'

const api = wanderwheel('')
type Props = { tripId: string; routeDetails?: string; revision: number; canEdit: boolean; onChanged: () => Promise<void> }
export function PlanChat({ tripId, routeDetails, revision, canEdit, onChanged }: Props) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'chat' | 'versions'>('chat')
  const [versions, setVersions] = useState<PlanVersion[]>([])
  const [currentRevision, setRevision] = useState(revision)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [confirmation, setConfirmation] = useState<string>()
  const [answers, setAnswers] = useState<{ message: string; reply: string }[]>([])
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (busy) return
    let active = true
    setLoading(true)
    api
      .trip(tripId)
      .planVersions()
      .then((result) => {
        if (active) {
          setVersions(result.versions)
          setRevision(result.revision)
        }
      })
      .catch(() => {
        if (active) setError('Could not load version history. Reopen the chat to retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [tripId, revision, open, busy])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [versions, answers, busy])
  async function change(versionId?: string) {
    if (busy) return
    setBusy(true)
    setError('')
    const sent = message.trim()
    try {
      const client = api.trip(tripId)
      const result = versionId
        ? await client.rollback(versionId, currentRevision)
        : await client.chat(sent, currentRevision)
      setVersions(result.versions)
      setRevision(result.revision)
      setConfirmation(undefined)
      if (!versionId) {
        setMessage('')
        setAnswers((a) => [...a, { message: sent, reply: result.reply }])
      }
      if (result.revision !== currentRevision) {
        try {
          await onChanged()
        } catch {
          setError('Plan saved. Reload the page to see the updated itinerary.')
        }
      }
    } catch (err) {
      const code = err instanceof MobileError ? err.code : ''
      setError(
        code === 'REVISION_CONFLICT' || code === 'PLAN_ENTRIES_CHANGED'
          ? 'The plan changed elsewhere. Reopen the chat to refresh, then try again.'
          : code === 'AI_UNAVAILABLE'
            ? 'Gemini is unavailable. Your plan has not changed; you can still restore a saved version.'
            : code === 'PLAN_VERSION_LIMIT'
              ? 'This trip has reached its saved-version limit. Your plan has not changed.'
              : code === 'FREE_PROMPT_LIMIT_REACHED'
                ? 'You’ve used all five free AI prompts. Upgrade on /pricing for unlimited AI planning.'
                : code === 'LOGGED_ACTIVITY_PROTECTED' || code === 'UNSAFE_PLAN_CHANGE'
                  ? 'That change conflicts with saved activities or dates. Try a more specific request.'
                  : 'Could not save the change. Reopen version history to check the current plan before retrying.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <aside className="plan-chat" aria-label="Trip planning chat">
      <button
        className="plan-chat-bar"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="plan-chat-content"
      >
        <MessageCircle size={19} />
        <strong>Plan with AI</strong>
        <span>{open ? 'Minimize' : 'Chat & versions'}</span>
        <ChevronDown size={18} style={{ transform: open ? undefined : 'rotate(180deg)' }} />
      </button>
      {open && (
        <div id="plan-chat-content" className="plan-chat-content">
          <div className="plan-chat-tabs">
            <Button
              size="sm"
              variant={tab === 'chat' ? 'default' : 'ghost'}
              onClick={() => setTab('chat')}
            >
              <MessageCircle />
              Chat
            </Button>
            <Button
              size="sm"
              variant={tab === 'versions' ? 'default' : 'ghost'}
              onClick={() => setTab('versions')}
            >
              <History />
              Versions ({versions.length})
            </Button>
          </div>
          <div className="plan-chat-scroll" aria-busy={busy || loading}>
            {loading ? (
              <p>Loading plan history…</p>
            ) : tab === 'chat' ? (
              <>
                <p className="plan-chat-intro">
                  AI can add or remove stops and adjust your itinerary. Your photos, rides, and
                  visited stops are protected. Each edit saves a version you can restore.
                </p>
                {routeDetails && (
                  <div className="plan-chat-intro">
                    <strong>Route details</strong>
                    <p className="whitespace-pre-wrap">{routeDetails}</p>
                  </div>
                )}
                {versions
                  .filter((v) => v.source !== 'original')
                  .map((v) => (
                    <div key={v.id} className="plan-chat-exchange">
                      <p>
                        <strong>You</strong>
                        <br />
                        {v.message}
                      </p>
                      <p>
                        <strong>
                          {v.source === 'rollback' ? 'Restored plan' : 'Gemini'} · saved version{' '}
                          {versions.indexOf(v) + 1}
                        </strong>
                        <br />
                        {v.reply}
                      </p>
                    </div>
                  ))}
                {answers
                  .filter(
                    (a) => !versions.some((v) => v.message === a.message && v.reply === a.reply),
                  )
                  .map((a, i) => (
                    <div key={i} className="plan-chat-exchange">
                      <p>
                        <strong>You</strong>
                        <br />
                        {a.message}
                      </p>
                      <p>
                        <strong>Gemini</strong>
                        <br />
                        {a.reply}
                      </p>
                    </div>
                  ))}
                {busy && <p role="status">Updating your plan…</p>}
                <div ref={end} />
              </>
            ) : (
              <>
                <p className="plan-chat-intro">
                  Restoring adds a new version. Earlier versions stay in this timeline, and logged
                  activities are protected.
                </p>
                {!versions.length && (
                  <p>Your original plan will be saved with your first AI edit.</p>
                )}
                <ol className="plan-version-list">
                  {[...versions].reverse().map((v) => (
                    <li key={v.id}>
                      <strong>
                        Version {versions.indexOf(v) + 1} ·{' '}
                        {v.source === 'original'
                          ? 'Saved plan'
                          : v.source === 'rollback'
                            ? 'Restored plan'
                            : 'Gemini edit'}
                      </strong>
                      <time dateTime={v.createdAt}>{new Date(v.createdAt).toLocaleString()}</time>
                      <p>{v.message || v.reply}</p>
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || loading}
                          onClick={() => setConfirmation(v.id)}
                        >
                          <RotateCcw />
                          Restore this version
                        </Button>
                      )}
                      {confirmation === v.id && (
                        <div className="plan-restore-confirm">
                          <p>
                            Restore version {versions.indexOf(v) + 1}? Your current plan stays in
                            history.
                          </p>
                          <Button size="sm" disabled={busy} onClick={() => void change(v.id)}>
                            Restore plan
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setConfirmation(undefined)}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </>
            )}
          </div>
          {error && (
            <p className="plan-chat-error" role="alert">
              {error}{' '}
              {error.includes('Upgrade') && <a href="/pricing">View pricing</a>}
            </p>
          )}
          {tab === 'chat' &&
            (canEdit ? (
              <form
                className="plan-chat-compose"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (message.trim() && !loading) void change()
                }}
              >
                <label className="sr-only" htmlFor="plan-message">
                  Ask Gemini to change your plan
                </label>
                <textarea
                  id="plan-message"
                  placeholder="Make day 2 more relaxed…"
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  disabled={busy}
                  rows={2}
                />
                <Button
                  type="submit"
                  size="icon"
                  disabled={busy || loading || !message.trim()}
                  aria-label="Send plan change"
                >
                  <Send size={18} />
                </Button>
              </form>
            ) : (
              <p className="plan-chat-intro">
                Trip owners and editors can change and restore this plan.
              </p>
            ))}
        </div>
      )}
    </aside>
  )
}
