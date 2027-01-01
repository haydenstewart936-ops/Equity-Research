import type { SecDisplayUnit } from './secShared'

export const USER_PREFERENCES_STORAGE_KEY = 'equity-research:preferences:v1'

export const DEFAULT_DISPLAY_UNIT: SecDisplayUnit = 'billions'

export interface UserPreferences {
  defaultDisplayUnit: SecDisplayUnit
}

export interface PreferencesStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export type SavePreferencesResult =
  | { ok: true; value: UserPreferences }
  | {
      ok: false
      error: 'storage-unavailable' | 'storage-write-failed' | 'invalid-value'
    }

function isDisplayUnit(value: unknown): value is SecDisplayUnit {
  return value === 'billions' || value === 'millions'
}

function getBrowserStorage(): PreferencesStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null
    }
    return window.localStorage
  } catch {
    return null
  }
}

export function loadUserPreferences(
  storage: PreferencesStorage | null = getBrowserStorage(),
): UserPreferences {
  const fallback: UserPreferences = { defaultDisplayUnit: DEFAULT_DISPLAY_UNIT }
  if (!storage) return fallback

  let raw: string | null
  try {
    raw = storage.getItem(USER_PREFERENCES_STORAGE_KEY)
  } catch {
    return fallback
  }

  if (!raw) return fallback

  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return fallback
    }

    const candidate = (parsed as Record<string, unknown>).defaultDisplayUnit
    return {
      defaultDisplayUnit: isDisplayUnit(candidate)
        ? candidate
        : DEFAULT_DISPLAY_UNIT,
    }
  } catch {
    return fallback
  }
}

export function saveUserPreferences(
  preferences: UserPreferences,
  storage: PreferencesStorage | null = getBrowserStorage(),
): SavePreferencesResult {
  if (!isDisplayUnit(preferences.defaultDisplayUnit)) {
    return { ok: false, error: 'invalid-value' }
  }

  if (!storage) {
    return { ok: false, error: 'storage-unavailable' }
  }

  const normalized: UserPreferences = {
    defaultDisplayUnit: preferences.defaultDisplayUnit,
  }

  try {
    storage.setItem(USER_PREFERENCES_STORAGE_KEY, JSON.stringify(normalized))
    return { ok: true, value: normalized }
  } catch {
    return { ok: false, error: 'storage-write-failed' }
  }
}

export function loadDefaultDisplayUnit(
  storage: PreferencesStorage | null = getBrowserStorage(),
): SecDisplayUnit {
  return loadUserPreferences(storage).defaultDisplayUnit
}

export function saveDefaultDisplayUnit(
  unit: SecDisplayUnit,
  storage: PreferencesStorage | null = getBrowserStorage(),
): SavePreferencesResult {
  return saveUserPreferences({ defaultDisplayUnit: unit }, storage)
}
