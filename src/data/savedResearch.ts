import { normalizeTicker } from '../lib/secTickerLookup'

export const SAVED_RESEARCH_STORAGE_KEY = 'equity-research:v1:saved-research'

export interface WatchlistItem {
  ticker: string
  companyName: string
  cik?: string
  addedAt: string
}

export interface ResearchNote {
  ticker: string
  content: string
  updatedAt: string
}

export interface SavedDcfAssumptions {
  ticker: string
  fields: Record<string, string>
  savedAt: string
}

export interface SavedResearch {
  watchlist: WatchlistItem[]
  notes: ResearchNote[]
  dcfAssumptions: SavedDcfAssumptions[]
}

export interface WatchlistItemInput {
  ticker: string
  companyName?: string
  cik?: string
}

export type SavedResearchError =
  | 'storage-unavailable'
  | 'storage-read-failed'
  | 'storage-write-failed'
  | 'corrupt-json'
  | 'invalid-data'
  | 'invalid-ticker'
  | 'invalid-input'

export type SavedResearchResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: SavedResearchError }

export interface SavedResearchStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface SavedResearchAdapter {
  loadSavedResearch(): Promise<SavedResearchResult<SavedResearch>>
  toggleWatchlistTicker(
    item: WatchlistItemInput,
  ): Promise<SavedResearchResult<boolean>>
  isInWatchlist(ticker: string): Promise<SavedResearchResult<boolean>>
  saveResearchNote(
    ticker: string,
    content: string,
  ): Promise<SavedResearchResult<ResearchNote>>
  deleteResearchNote(ticker: string): Promise<SavedResearchResult<boolean>>
  saveDcfAssumptions(
    ticker: string,
    fields: Record<string, string>,
  ): Promise<SavedResearchResult<SavedDcfAssumptions>>
  getSavedDcfAssumptions(
    ticker: string,
  ): Promise<SavedResearchResult<SavedDcfAssumptions | null>>
  deleteDcfAssumptions(ticker: string): Promise<SavedResearchResult<boolean>>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(
  value: Record<string, unknown>,
  requiredKeys: string[],
  optionalKeys: string[] = [],
): boolean {
  const keys = Object.keys(value)
  return (
    requiredKeys.every((key) => Object.hasOwn(value, key)) &&
    keys.every((key) => requiredKeys.includes(key) || optionalKeys.includes(key))
  )
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false

  try {
    return new Date(value).toISOString() === value
  } catch {
    return false
  }
}

function isCanonicalTicker(value: unknown): value is string {
  return typeof value === 'string' && normalizeTicker(value) === value
}

function isValidCik(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{1,10}$/.test(value) &&
    !/^0+$/.test(value)
  )
}

function isValidWatchlistItem(value: unknown): value is WatchlistItem {
  if (!isRecord(value)) return false
  if (
    !hasExactKeys(
      value,
      ['ticker', 'companyName', 'addedAt'],
      ['cik'],
    ) ||
    !isCanonicalTicker(value.ticker) ||
    typeof value.companyName !== 'string' ||
    value.companyName.trim().length === 0 ||
    !isTimestamp(value.addedAt)
  ) {
    return false
  }

  return !Object.hasOwn(value, 'cik') || isValidCik(value.cik)
}

function isValidResearchNote(value: unknown): value is ResearchNote {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['ticker', 'content', 'updatedAt']) &&
    isCanonicalTicker(value.ticker) &&
    typeof value.content === 'string' &&
    isTimestamp(value.updatedAt)
  )
}

function isValidDcfAssumptions(value: unknown): value is SavedDcfAssumptions {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ['ticker', 'fields', 'savedAt']) ||
    !isCanonicalTicker(value.ticker) ||
    !isTimestamp(value.savedAt) ||
    !isRecord(value.fields)
  ) {
    return false
  }

  return Object.entries(value.fields).every(
    ([key, field]) => key.trim().length > 0 && typeof field === 'string',
  )
}

function hasUniqueTickers(
  items: Array<{ ticker: string }>,
): boolean {
  return new Set(items.map((item) => item.ticker)).size === items.length
}

function isValidSavedResearch(value: unknown): value is SavedResearch & {
  version: 1
} {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      'version',
      'watchlist',
      'notes',
      'dcfAssumptions',
    ]) ||
    value.version !== 1 ||
    !Array.isArray(value.watchlist) ||
    !Array.isArray(value.notes) ||
    !Array.isArray(value.dcfAssumptions) ||
    !value.watchlist.every(isValidWatchlistItem) ||
    !value.notes.every(isValidResearchNote) ||
    !value.dcfAssumptions.every(isValidDcfAssumptions)
  ) {
    return false
  }

  return (
    hasUniqueTickers(value.watchlist) &&
    hasUniqueTickers(value.notes) &&
    hasUniqueTickers(value.dcfAssumptions)
  )
}

function getBrowserStorage(): SavedResearchStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function cloneEmptySavedResearch(): SavedResearch {
  return {
    watchlist: [],
    notes: [],
    dcfAssumptions: [],
  }
}

function resultError<T>(error: SavedResearchError): SavedResearchResult<T> {
  return { ok: false, error }
}

function validateTicker(ticker: string): string | null {
  return normalizeTicker(ticker)
}

function validateFields(
  fields: Record<string, string>,
): Record<string, string> | null {
  if (!isRecord(fields)) return null

  const entries = Object.entries(fields)
  if (
    !entries.every(
      ([key, value]) => key.trim().length > 0 && typeof value === 'string',
    )
  ) {
    return null
  }

  return Object.fromEntries(entries)
}

export function createLocalStorageSavedResearchAdapter(
  providedStorage?: SavedResearchStorage,
): SavedResearchAdapter {
  function getStorage(): SavedResearchStorage | null {
    return providedStorage ?? getBrowserStorage()
  }

  function read(): SavedResearchResult<SavedResearch> {
    const storage = getStorage()
    if (!storage) return resultError('storage-unavailable')

    let raw: string | null
    try {
      raw = storage.getItem(SAVED_RESEARCH_STORAGE_KEY)
    } catch {
      return resultError('storage-read-failed')
    }

    if (raw === null) {
      return { ok: true, value: cloneEmptySavedResearch() }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return resultError('corrupt-json')
    }

    if (!isValidSavedResearch(parsed)) return resultError('invalid-data')

    return {
      ok: true,
      value: {
        watchlist: parsed.watchlist,
        notes: parsed.notes,
        dcfAssumptions: parsed.dcfAssumptions,
      },
    }
  }

  function write(
    savedResearch: SavedResearch,
  ): SavedResearchResult<SavedResearch> {
    const storage = getStorage()
    if (!storage) return resultError('storage-unavailable')

    try {
      storage.setItem(
        SAVED_RESEARCH_STORAGE_KEY,
        JSON.stringify({ version: 1, ...savedResearch }),
      )
    } catch {
      return resultError('storage-write-failed')
    }

    return { ok: true, value: savedResearch }
  }

  return {
    async loadSavedResearch() {
      return read()
    },

    async toggleWatchlistTicker(item) {
      const ticker = validateTicker(item.ticker)
      if (!ticker) return resultError('invalid-ticker')

      const current = read()
      if (!current.ok) return current

      const existing = current.value.watchlist.some(
        (savedItem) => savedItem.ticker === ticker,
      )
      const watchlist = existing
        ? current.value.watchlist.filter(
            (savedItem) => savedItem.ticker !== ticker,
          )
        : null

      if (watchlist) {
        const saved = write({ ...current.value, watchlist })
        return saved.ok ? { ok: true, value: false } : saved
      }

      const companyName = item.companyName?.trim()
      if (!companyName) return resultError('invalid-input')
      if (item.cik !== undefined && !isValidCik(item.cik)) {
        return resultError('invalid-input')
      }

      const nextItem: WatchlistItem = {
        ticker,
        companyName,
        ...(item.cik === undefined ? {} : { cik: item.cik }),
        addedAt: new Date().toISOString(),
      }
      const saved = write({
        ...current.value,
        watchlist: [...current.value.watchlist, nextItem],
      })
      return saved.ok ? { ok: true, value: true } : saved
    },

    async isInWatchlist(input) {
      const ticker = validateTicker(input)
      if (!ticker) return resultError('invalid-ticker')

      const current = read()
      if (!current.ok) return current

      return {
        ok: true,
        value: current.value.watchlist.some(
          (item) => item.ticker === ticker,
        ),
      }
    },

    async saveResearchNote(input, content) {
      const ticker = validateTicker(input)
      if (!ticker) return resultError('invalid-ticker')
      if (typeof content !== 'string') return resultError('invalid-input')

      const current = read()
      if (!current.ok) return current

      const note: ResearchNote = {
        ticker,
        content,
        updatedAt: new Date().toISOString(),
      }
      const notes = [
        ...current.value.notes.filter((savedNote) => savedNote.ticker !== ticker),
        note,
      ]
      const saved = write({ ...current.value, notes })
      return saved.ok ? { ok: true, value: note } : saved
    },

    async deleteResearchNote(input) {
      const ticker = validateTicker(input)
      if (!ticker) return resultError('invalid-ticker')

      const current = read()
      if (!current.ok) return current

      const notes = current.value.notes.filter(
        (note) => note.ticker !== ticker,
      )
      const deleted = notes.length !== current.value.notes.length
      const saved = write({ ...current.value, notes })
      return saved.ok ? { ok: true, value: deleted } : saved
    },

    async saveDcfAssumptions(input, inputFields) {
      const ticker = validateTicker(input)
      if (!ticker) return resultError('invalid-ticker')

      const fields = validateFields(inputFields)
      if (!fields) return resultError('invalid-input')

      const current = read()
      if (!current.ok) return current

      const assumptions: SavedDcfAssumptions = {
        ticker,
        fields,
        savedAt: new Date().toISOString(),
      }
      const dcfAssumptions = [
        ...current.value.dcfAssumptions.filter(
          (saved) => saved.ticker !== ticker,
        ),
        assumptions,
      ]
      const saved = write({ ...current.value, dcfAssumptions })
      return saved.ok ? { ok: true, value: assumptions } : saved
    },

    async getSavedDcfAssumptions(input) {
      const ticker = validateTicker(input)
      if (!ticker) return resultError('invalid-ticker')

      const current = read()
      if (!current.ok) return current

      return {
        ok: true,
        value:
          current.value.dcfAssumptions.find(
            (assumptions) => assumptions.ticker === ticker,
          ) ?? null,
      }
    },

    async deleteDcfAssumptions(input) {
      const ticker = validateTicker(input)
      if (!ticker) return resultError('invalid-ticker')

      const current = read()
      if (!current.ok) return current

      const dcfAssumptions = current.value.dcfAssumptions.filter(
        (assumptions) => assumptions.ticker !== ticker,
      )
      const deleted =
        dcfAssumptions.length !== current.value.dcfAssumptions.length
      const saved = write({ ...current.value, dcfAssumptions })
      return saved.ok ? { ok: true, value: deleted } : saved
    },
  }
}

const defaultAdapter = createLocalStorageSavedResearchAdapter()

export function loadSavedResearch(
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<SavedResearch>> {
  return adapter.loadSavedResearch()
}

export function toggleWatchlistTicker(
  item: WatchlistItemInput,
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<boolean>> {
  return adapter.toggleWatchlistTicker(item)
}

export function isInWatchlist(
  ticker: string,
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<boolean>> {
  return adapter.isInWatchlist(ticker)
}

export function saveResearchNote(
  ticker: string,
  content: string,
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<ResearchNote>> {
  return adapter.saveResearchNote(ticker, content)
}

export function deleteResearchNote(
  ticker: string,
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<boolean>> {
  return adapter.deleteResearchNote(ticker)
}

export function saveDcfAssumptions(
  ticker: string,
  fields: Record<string, string>,
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<SavedDcfAssumptions>> {
  return adapter.saveDcfAssumptions(ticker, fields)
}

export function getSavedDcfAssumptions(
  ticker: string,
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<SavedDcfAssumptions | null>> {
  return adapter.getSavedDcfAssumptions(ticker)
}

export function deleteDcfAssumptions(
  ticker: string,
  adapter: SavedResearchAdapter = defaultAdapter,
): Promise<SavedResearchResult<boolean>> {
  return adapter.deleteDcfAssumptions(ticker)
}

export function savedResearchErrorMessage(
  error: SavedResearchError,
): string {
  switch (error) {
    case 'storage-unavailable':
      return 'Browser storage is unavailable.'
    case 'storage-read-failed':
      return 'Saved research could not be read from this browser.'
    case 'storage-write-failed':
      return 'Saved research could not be written. Browser storage may be full.'
    case 'corrupt-json':
      return 'Saved research data is unreadable. It was left unchanged.'
    case 'invalid-data':
      return 'Saved research data has an unsupported or invalid format.'
    case 'invalid-ticker':
      return 'Enter a valid ticker symbol.'
    case 'invalid-input':
      return 'The saved research details are invalid.'
  }
}
