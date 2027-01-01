import { useEffect } from 'react'
import { ResearchNotesCard } from './ResearchNotesCard'

interface ResearchNotesDrawerProps {
  ticker: string
  companyName?: string
  open: boolean
  onClose: () => void
}

export function ResearchNotesDrawer({
  ticker,
  companyName,
  open,
  onClose,
}: ResearchNotesDrawerProps) {
  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const headingId = `notes-drawer-heading-${ticker}`

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-50 flex justify-end transition-opacity duration-200 ${
        open ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0'
      }`}
    >
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-ink/35 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <aside
        aria-labelledby={headingId}
        aria-modal="true"
        className={`relative z-10 flex h-full w-full max-w-md flex-col border-l border-rule bg-canvas shadow-xl transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
        role="dialog"
      >
        <div className="flex items-start justify-between gap-3 border-b border-rule bg-surface px-4 py-3.5">
          <div className="min-w-0">
            <h2
              className="truncate font-serif text-lg font-semibold text-ink"
              id={headingId}
            >
              Notes · {ticker}
            </h2>
            {companyName && (
              <p className="truncate text-xs text-ink-muted">{companyName}</p>
            )}
          </div>
          <button
            aria-label="Close research notes drawer"
            className="shrink-0 rounded-md border border-rule-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-olive hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive"
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <ResearchNotesCard ticker={ticker} />
        </div>
      </aside>
    </div>
  )
}
