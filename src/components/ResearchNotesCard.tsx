import { useEffect, useState } from 'react'
import { normalizeTicker } from '../lib/secTickerLookup'
import {
  deleteResearchNote,
  loadSavedResearch,
  savedResearchErrorMessage,
  saveResearchNote,
} from '../data/savedResearch'

interface ResearchNotesCardProps {
  ticker: string
}

function formatSavedAt(timestamp: string | null): string | null {
  if (!timestamp) return null
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return null
  return date.toLocaleString()
}

export function ResearchNotesCard({ ticker }: ResearchNotesCardProps) {
  const [content, setContent] = useState('')
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [loadedTicker, setLoadedTicker] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [messageIsError, setMessageIsError] = useState(false)
  const pending = saving || loadedTicker !== ticker

  useEffect(() => {
    let active = true

    void loadSavedResearch().then((result) => {
      if (!active) return
      if (!result.ok) {
        setContent('')
        setSavedAt(null)
        setMessage(savedResearchErrorMessage(result.error))
        setMessageIsError(true)
      } else {
        const normalizedTicker = normalizeTicker(ticker)
        const note = result.value.notes.find(
          (savedNote) => savedNote.ticker === normalizedTicker,
        )
        setContent(note?.content ?? '')
        setSavedAt(note?.updatedAt ?? null)
        setMessage(null)
      }
      setLoadedTicker(ticker)
    })

    return () => {
      active = false
    }
  }, [ticker])

  async function handleSave() {
    setSaving(true)
    setMessage(null)
    const result = await saveResearchNote(ticker, content)
    if (result.ok) {
      setSavedAt(result.value.updatedAt)
      setMessage('Note saved in this browser.')
      setMessageIsError(false)
    } else {
      setMessage(savedResearchErrorMessage(result.error))
      setMessageIsError(true)
    }
    setSaving(false)
  }

  async function handleClear() {
    setSaving(true)
    setMessage(null)
    const result = await deleteResearchNote(ticker)
    if (result.ok) {
      setContent('')
      setSavedAt(null)
      setMessage(result.value ? 'Note cleared.' : 'There was no saved note.')
      setMessageIsError(false)
    } else {
      setMessage(savedResearchErrorMessage(result.error))
      setMessageIsError(true)
    }
    setSaving(false)
  }

  const currentContent = loadedTicker === ticker ? content : ''
  const currentSavedAt = loadedTicker === ticker ? savedAt : null
  const formattedSavedAt = formatSavedAt(currentSavedAt)

  return (
    <section
      aria-labelledby="research-notes-heading"
      className="rounded-lg border border-rule bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg font-semibold text-ink" id="research-notes-heading">
            Research notes
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Stored locally in this browser
          </p>
        </div>
        {formattedSavedAt && (
          <p className="text-xs text-ink-subtle">
            Last saved <time dateTime={currentSavedAt ?? undefined}>{formattedSavedAt}</time>
          </p>
        )}
      </div>

      <label className="sr-only" htmlFor={`research-notes-${ticker}`}>
        Notes for {ticker}
      </label>
      <textarea
        className="mt-3 min-h-32 w-full resize-y border border-rule-strong px-3 py-2 text-sm leading-6 outline-none focus:border-olive focus:ring-2 focus:ring-olive/20 disabled:bg-surface-subtle"
        disabled={pending}
        id={`research-notes-${ticker}`}
        onChange={(event) => {
          setContent(event.target.value)
          setMessage(null)
        }}
        placeholder={`Add research notes for ${ticker}...`}
        value={currentContent}
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          className="rounded-md bg-olive px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-olive-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
          disabled={pending}
          onClick={() => void handleSave()}
          type="button"
        >
          Save note
        </button>
        <button
          className="rounded-md border border-rule-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
          disabled={pending || (!currentContent && !currentSavedAt)}
          onClick={() => void handleClear()}
          type="button"
        >
          Clear
        </button>
        {message && (
          <p
            className={`text-xs ${messageIsError ? 'text-brick' : 'text-ink-muted'}`}
            role={messageIsError ? 'alert' : 'status'}
          >
            {message}
          </p>
        )}
      </div>
    </section>
  )
}
