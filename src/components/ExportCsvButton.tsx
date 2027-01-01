import { sanitizeCsvFilename } from '../lib/csvExport'

interface ExportCsvButtonProps {
  filename: string
  getCsv: () => string
  label?: string
  disabled?: boolean
}

export function ExportCsvButton({
  filename,
  getCsv,
  label = 'Export CSV',
  disabled = false,
}: ExportCsvButtonProps) {
  function handleExport() {
    const csv = getCsv()
    const safeFilename = sanitizeCsvFilename(filename)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)

    const link = document.createElement('a')
    link.href = url
    link.download = safeFilename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <button
      aria-label={`Download ${label} as CSV`}
      className="inline-flex items-center gap-1.5 rounded-md border border-olive-border bg-olive-soft px-3 py-1.5 text-sm font-medium text-olive transition-colors hover:border-olive hover:bg-olive hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive disabled:cursor-not-allowed disabled:opacity-50"
      disabled={disabled}
      onClick={handleExport}
      type="button"
    >
      <svg
        aria-hidden="true"
        className="h-3.5 w-3.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
      >
        <path d="M12 3v12" />
        <path d="m7 10 5 5 5-5" />
        <path d="M5 21h14" />
      </svg>
      {label}
    </button>
  )
}
