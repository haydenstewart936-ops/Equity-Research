import { Link } from 'react-router'

const GITHUB_REPO_URL = 'https://github.com/haydenstewart936-ops/Equity-Research'

export function SiteFooter() {
  return (
    <footer className="mt-8 border-t border-rule bg-surface/80">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-xs text-ink-muted">
        <p>Built by Hayden Stewart · Data from SEC EDGAR · Not investment advice</p>
        <div className="flex items-center gap-4">
          <Link
            className="font-medium text-olive hover:text-olive-hover hover:underline"
            to="/settings"
          >
            Settings &amp; About
          </Link>
          <a
            className="font-medium text-olive hover:text-olive-hover hover:underline"
            href={GITHUB_REPO_URL}
            rel="noreferrer"
            target="_blank"
          >
            GitHub ↗
          </a>
        </div>
      </div>
    </footer>
  )
}
