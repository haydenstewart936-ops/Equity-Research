import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { loadSavedResearch } from '../data/savedResearch'
import { normalizeTicker } from '../lib/secTickerLookup'
import { ResearchNotesCard } from './ResearchNotesCard'

interface ResearchNotesDrawerProps {
  ticker: string
  companyName?: string
  open: boolean
  onClose: () => void
  onOpen?: () => void
}

interface NotepadPosition {
  left: number
  top: number
}

const VIEWPORT_MARGIN = 8

function clampPosition(
  left: number,
  top: number,
  width: number,
  height: number,
): NotepadPosition {
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN)
  const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN)
  return {
    left: Math.min(Math.max(VIEWPORT_MARGIN, left), maxLeft),
    top: Math.min(Math.max(VIEWPORT_MARGIN, top), maxTop),
  }
}

export function ResearchNotesDrawer({
  ticker,
  companyName,
  open,
  onClose,
  onOpen,
}: ResearchNotesDrawerProps) {
  const panelRef = useRef<HTMLElement | null>(null)
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null)
  const [position, setPosition] = useState<NotepadPosition | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [hasSavedNote, setHasSavedNote] = useState(false)

  useEffect(() => {
    let active = true

    void loadSavedResearch().then((result) => {
      if (!active || !result.ok) return
      const normalized = normalizeTicker(ticker)
      const note = result.value.notes.find((item) => item.ticker === normalized)
      setHasSavedNote(Boolean(note && note.content.trim().length > 0))
    })

    return () => {
      active = false
    }
  }, [ticker, open])

  useEffect(() => {
    if (!open || !position) return

    function handleResize() {
      const panel = panelRef.current
      if (!panel) return
      const rect = panel.getBoundingClientRect()
      setPosition((current) =>
        current ? clampPosition(current.left, current.top, rect.width, rect.height) : null,
      )
    }

    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [open, position])

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement).closest('button')) return
      const panel = panelRef.current
      if (!panel) return

      const rect = panel.getBoundingClientRect()
      dragOffsetRef.current = {
        dx: event.clientX - rect.left,
        dy: event.clientY - rect.top,
      }
      setPosition({ left: rect.left, top: rect.top })
      setIsDragging(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    [],
  )

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const offset = dragOffsetRef.current
      const panel = panelRef.current
      if (!offset || !panel) return

      const rect = panel.getBoundingClientRect()
      setPosition(
        clampPosition(
          event.clientX - offset.dx,
          event.clientY - offset.dy,
          rect.width,
          rect.height,
        ),
      )
    },
    [],
  )

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!dragOffsetRef.current) return
      dragOffsetRef.current = null
      setIsDragging(false)
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    },
    [],
  )

  function handleKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    }
  }

  function handleCloseAndReset() {
    setPosition(null)
    onClose()
  }

  if (!open) {
    if (!onOpen) return null
    return (
      <button
        aria-label={`Open floating notes for ${ticker}${hasSavedNote ? ' (saved note exists)' : ''}`}
        className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-olive-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink shadow-md transition-colors hover:border-olive hover:bg-olive-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
        onClick={onOpen}
        type="button"
      >
        <span
          aria-hidden="true"
          className={`inline-block h-2 w-2 rounded-full ${
            hasSavedNote ? 'bg-olive' : 'bg-rule-strong'
          }`}
        />
        <span>Notes · {ticker}</span>
      </button>
    )
  }

  const headingId = `notes-notepad-heading-${ticker}`

  return (
    <aside
      aria-labelledby={headingId}
      className="fixed z-40 flex max-h-[calc(100vh-1.5rem)] w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-lg border border-olive-border bg-canvas shadow-md"
      onKeyDown={handleKeyDown}
      ref={panelRef}
      role="region"
      style={
        position
          ? { left: `${position.left}px`, top: `${position.top}px` }
          : { right: '1rem', bottom: '1rem' }
      }
    >
      <div
        className={`flex select-none items-center justify-between gap-2 border-b border-rule bg-surface px-3 py-2 touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onPointerCancel={handlePointerUp}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block h-2 w-2 shrink-0 rounded-full ${
              hasSavedNote ? 'bg-olive' : 'bg-rule-strong'
            }`}
          />
          <div className="min-w-0">
            <h2
              className="truncate font-serif text-sm font-semibold text-ink"
              id={headingId}
            >
              Notes · {ticker}
            </h2>
            {companyName && (
              <p className="truncate text-[11px] text-ink-subtle">
                {companyName}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            aria-label={`Minimize notes for ${ticker}`}
            className="rounded px-2 py-0.5 text-sm font-medium leading-none text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
            onClick={onClose}
            title="Minimize"
            type="button"
          >
            —
          </button>
          <button
            aria-label={`Close notes for ${ticker}`}
            className="rounded px-2 py-0.5 text-sm font-medium leading-none text-ink-muted transition-colors hover:bg-brick-soft hover:text-brick focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
            onClick={handleCloseAndReset}
            title="Close"
            type="button"
          >
            ×
          </button>
        </div>
      </div>

      <div className="overflow-y-auto p-3">
        <ResearchNotesCard ticker={ticker} />
      </div>
    </aside>
  )
}
