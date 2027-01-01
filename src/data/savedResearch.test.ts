import { beforeEach, describe, expect, it } from 'vitest'
import {
  createLocalStorageSavedResearchAdapter,
  deleteDcfAssumptions,
  deleteResearchNote,
  getSavedDcfAssumptions,
  isInWatchlist,
  loadSavedResearch,
  SAVED_RESEARCH_STORAGE_KEY,
  saveDcfAssumptions,
  saveResearchNote,
  toggleWatchlistTicker,
  type SavedResearchAdapter,
  type SavedResearchStorage,
} from './savedResearch'

class MemoryStorage implements SavedResearchStorage {
  readonly values = new Map<string, string>()
  shouldThrowOnRead = false
  shouldThrowOnWrite = false

  getItem(key: string): string | null {
    if (this.shouldThrowOnRead) throw new Error('read blocked')
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    if (this.shouldThrowOnWrite) throw new Error('quota exceeded')
    this.values.set(key, value)
  }
}

describe('saved research storage', () => {
  let storage: MemoryStorage
  let adapter: SavedResearchAdapter

  beforeEach(() => {
    storage = new MemoryStorage()
    adapter = createLocalStorageSavedResearchAdapter(storage)
  })

  it('uses the versioned key and loads an empty state when no data exists', async () => {
    const result = await loadSavedResearch(adapter)

    expect(SAVED_RESEARCH_STORAGE_KEY).toBe('equity-research:v1:saved-research')
    expect(result).toEqual({
      ok: true,
      value: { watchlist: [], notes: [], dcfAssumptions: [] },
    })
  })

  it('round-trips watchlist entries, notes, and DCF assumptions', async () => {
    const watchlist = await toggleWatchlistTicker(
      { ticker: 'aapl', companyName: 'Apple Inc.', cik: '0000320193' },
      adapter,
    )
    const note = await saveResearchNote('AAPL', 'Review services growth.', adapter)
    const assumptions = await saveDcfAssumptions(
      'AAPL',
      { revenueGrowth: '5.25', taxRate: '' },
      adapter,
    )

    expect(watchlist).toMatchObject({ ok: true, value: true })
    expect(note).toMatchObject({
      ok: true,
      value: { ticker: 'AAPL', content: 'Review services growth.' },
    })
    expect(assumptions).toMatchObject({
      ok: true,
      value: { ticker: 'AAPL', fields: { revenueGrowth: '5.25', taxRate: '' } },
    })

    const loaded = await loadSavedResearch(adapter)
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.value.watchlist).toMatchObject([
      { ticker: 'AAPL', companyName: 'Apple Inc.', cik: '0000320193' },
    ])
    expect(loaded.value.notes).toMatchObject([
      { ticker: 'AAPL', content: 'Review services growth.' },
    ])
    expect(loaded.value.dcfAssumptions).toMatchObject([
      { ticker: 'AAPL', fields: { revenueGrowth: '5.25', taxRate: '' } },
    ])
    expect(storage.values.has(SAVED_RESEARCH_STORAGE_KEY)).toBe(true)
  })

  it('recovers gracefully from malformed JSON without overwriting it', async () => {
    storage.values.set(SAVED_RESEARCH_STORAGE_KEY, '{not json')

    await expect(loadSavedResearch(adapter)).resolves.toEqual({
      ok: false,
      error: 'corrupt-json',
    })
    await expect(
      toggleWatchlistTicker(
        { ticker: 'AAPL', companyName: 'Apple Inc.' },
        adapter,
      ),
    ).resolves.toEqual({ ok: false, error: 'corrupt-json' })
    expect(storage.values.get(SAVED_RESEARCH_STORAGE_KEY)).toBe('{not json')
  })

  it('rejects invalid schemas, extra keys, and duplicate tickers on read', async () => {
    storage.values.set(
      SAVED_RESEARCH_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        watchlist: [
          {
            ticker: 'aapl',
            companyName: 'Apple Inc.',
            addedAt: new Date().toISOString(),
          },
        ],
        notes: [],
        dcfAssumptions: [],
      }),
    )
    await expect(loadSavedResearch(adapter)).resolves.toEqual({
      ok: false,
      error: 'invalid-data',
    })

    storage.values.set(
      SAVED_RESEARCH_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        watchlist: [],
        notes: [],
        dcfAssumptions: [],
        unexpected: true,
      }),
    )
    await expect(loadSavedResearch(adapter)).resolves.toEqual({
      ok: false,
      error: 'invalid-data',
    })
  })

  it('reports unavailable storage and read/write exceptions instead of throwing', async () => {
    const unavailable = createLocalStorageSavedResearchAdapter()
    await expect(loadSavedResearch(unavailable)).resolves.toEqual({
      ok: false,
      error: 'storage-unavailable',
    })

    storage.shouldThrowOnRead = true
    await expect(loadSavedResearch(adapter)).resolves.toEqual({
      ok: false,
      error: 'storage-read-failed',
    })

    storage.shouldThrowOnRead = false
    storage.shouldThrowOnWrite = true
    await expect(
      toggleWatchlistTicker(
        { ticker: 'AAPL', companyName: 'Apple Inc.' },
        adapter,
      ),
    ).resolves.toEqual({ ok: false, error: 'storage-write-failed' })
  })

  it('toggles watchlist entries on and off and normalizes ticker input', async () => {
    await expect(
      toggleWatchlistTicker(
        { ticker: ' msft ', companyName: 'Microsoft Corporation' },
        adapter,
      ),
    ).resolves.toMatchObject({ ok: true, value: true })
    await expect(isInWatchlist('MSFT', adapter)).resolves.toEqual({
      ok: true,
      value: true,
    })
    await expect(
      toggleWatchlistTicker({ ticker: 'MsFt' }, adapter),
    ).resolves.toEqual({ ok: true, value: false })
    await expect(isInWatchlist('msft', adapter)).resolves.toEqual({
      ok: true,
      value: false,
    })
  })

  it('updates and deletes a note for the normalized ticker', async () => {
    const first = await saveResearchNote(' brk.b ', 'Initial note.', adapter)
    const second = await saveResearchNote('BRK.B', 'Updated note.', adapter)

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    const loaded = await loadSavedResearch(adapter)
    expect(loaded.ok && loaded.value.notes).toHaveLength(1)
    expect(loaded.ok && loaded.value.notes[0]).toMatchObject({
      ticker: 'BRK.B',
      content: 'Updated note.',
    })
    await expect(deleteResearchNote('brk.b', adapter)).resolves.toEqual({
      ok: true,
      value: true,
    })
    await expect(deleteResearchNote('BRK.B', adapter)).resolves.toEqual({
      ok: true,
      value: false,
    })
  })

  it('saves, retrieves, updates, and deletes DCF assumptions', async () => {
    await saveDcfAssumptions('wmt', { wacc: '8.0' }, adapter)
    await saveDcfAssumptions('WMT', { wacc: '8.5', terminalGrowth: '2.5' }, adapter)

    await expect(getSavedDcfAssumptions('wmt', adapter)).resolves.toMatchObject({
      ok: true,
      value: { ticker: 'WMT', fields: { wacc: '8.5', terminalGrowth: '2.5' } },
    })
    await expect(deleteDcfAssumptions('WMT', adapter)).resolves.toEqual({
      ok: true,
      value: true,
    })
    await expect(getSavedDcfAssumptions('WMT', adapter)).resolves.toEqual({
      ok: true,
      value: null,
    })
  })

  it('rejects invalid tickers and invalid data instead of persisting it', async () => {
    const invalidFields: Record<string, string> = { taxRate: '25' }
    Object.assign(invalidFields, { taxRate: 25 })

    await expect(
      toggleWatchlistTicker(
        { ticker: '../AAPL', companyName: 'Apple Inc.' },
        adapter,
      ),
    ).resolves.toEqual({ ok: false, error: 'invalid-ticker' })
    await expect(
      toggleWatchlistTicker({ ticker: 'AAPL' }, adapter),
    ).resolves.toEqual({ ok: false, error: 'invalid-input' })
    await expect(
      saveDcfAssumptions('AAPL', invalidFields, adapter),
    ).resolves.toEqual({ ok: false, error: 'invalid-input' })
    expect(storage.values.size).toBe(0)
  })
})
