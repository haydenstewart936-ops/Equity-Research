import { describe, expect, it } from 'vitest'
import { SAVED_RESEARCH_STORAGE_KEY } from './savedResearch'
import {
  DEFAULT_DISPLAY_UNIT,
  loadDefaultDisplayUnit,
  loadUserPreferences,
  saveDefaultDisplayUnit,
  USER_PREFERENCES_STORAGE_KEY,
  type PreferencesStorage,
} from './userPreferences'

function createMemoryStorage(
  initial: Record<string, string> = {},
): PreferencesStorage & { store: Map<string, string> } {
  const store = new Map(Object.entries(initial))
  return {
    store,
    getItem(key) {
      return store.get(key) ?? null
    },
    setItem(key, value) {
      store.set(key, value)
    },
  }
}

describe('userPreferences', () => {
  it('defaults to billions when storage is empty or unavailable', () => {
    const storage = createMemoryStorage()
    expect(loadDefaultDisplayUnit(storage)).toBe(DEFAULT_DISPLAY_UNIT)
    expect(loadUserPreferences(null)).toEqual({
      defaultDisplayUnit: 'billions',
    })
  })

  it('saves and loads display unit under its own versioned key', () => {
    const storage = createMemoryStorage({
      [SAVED_RESEARCH_STORAGE_KEY]: '{"keep":true}',
    })

    const saved = saveDefaultDisplayUnit('millions', storage)
    expect(saved).toEqual({
      ok: true,
      value: { defaultDisplayUnit: 'millions' },
    })
    expect(storage.store.get(USER_PREFERENCES_STORAGE_KEY)).toBe(
      JSON.stringify({ defaultDisplayUnit: 'millions' }),
    )
    expect(loadDefaultDisplayUnit(storage)).toBe('millions')
    expect(storage.store.get(SAVED_RESEARCH_STORAGE_KEY)).toBe('{"keep":true}')

    saveDefaultDisplayUnit('billions', storage)
    expect(loadDefaultDisplayUnit(storage)).toBe('billions')
  })

  it('recovers defensively from corrupt JSON, non-object JSON, and invalid unit strings', () => {
    expect(
      loadDefaultDisplayUnit(
        createMemoryStorage({ [USER_PREFERENCES_STORAGE_KEY]: '{broken' }),
      ),
    ).toBe('billions')

    expect(
      loadDefaultDisplayUnit(
        createMemoryStorage({ [USER_PREFERENCES_STORAGE_KEY]: '["millions"]' }),
      ),
    ).toBe('billions')

    expect(
      loadDefaultDisplayUnit(
        createMemoryStorage({
          [USER_PREFERENCES_STORAGE_KEY]: JSON.stringify({
            defaultDisplayUnit: 'thousands',
          }),
        }),
      ),
    ).toBe('billions')
  })

  it('handles storage read/write errors and invalid save inputs gracefully', () => {
    const throwingStorage: PreferencesStorage = {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('quota exceeded')
      },
    }

    expect(loadDefaultDisplayUnit(throwingStorage)).toBe('billions')
    expect(saveDefaultDisplayUnit('millions', throwingStorage)).toEqual({
      ok: false,
      error: 'storage-write-failed',
    })
    expect(saveDefaultDisplayUnit('millions', null)).toEqual({
      ok: false,
      error: 'storage-unavailable',
    })
    expect(
      saveDefaultDisplayUnit(
        'trillions' as 'billions',
        createMemoryStorage(),
      ),
    ).toEqual({
      ok: false,
      error: 'invalid-value',
    })
  })
})
