import { DEFAULT_PROFILE, DEFAULT_SETTINGS, SEED_LEADERBOARD } from './rules';
import type { LeaderboardEntry, UserProfile, UserSettings } from './types';

const PROFILE_KEY = 'midnight_heist_profile_v1';
const SETTINGS_KEY = 'midnight_heist_settings_v1';
const LEADERBOARD_KEY = 'midnight_heist_leaderboard_v1';

export function loadUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE, customization: { ...DEFAULT_PROFILE.customization } };
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      customization: {
        ...DEFAULT_PROFILE.customization,
        ...(parsed.customization ?? {}),
      },
      unlockedSkins: Array.isArray(parsed.unlockedSkins)
        ? parsed.unlockedSkins
        : [...DEFAULT_PROFILE.unlockedSkins],
    };
  } catch {
    return { ...DEFAULT_PROFILE, customization: { ...DEFAULT_PROFILE.customization } };
  }
}

export function saveUserProfile(profile: UserProfile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveUserSettings(settings: UserSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function loadLocalLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) return [...SEED_LEADERBOARD];
    const parsed = JSON.parse(raw) as LeaderboardEntry[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [...SEED_LEADERBOARD];
  } catch {
    return [...SEED_LEADERBOARD];
  }
}

export function saveLocalLeaderboardEntry(entry: LeaderboardEntry): LeaderboardEntry[] {
  const existing = loadLocalLeaderboard();
  const merged = [entry, ...existing]
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(merged));
  } catch {
    // Ignore
  }
  return merged;
}
