const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const BASE_LOCK_MS = 60 * 1000;
const GLOBAL_WINDOW_MS = 60 * 60 * 1000;
const GLOBAL_MAX_FAILURES = 50;
const GLOBAL_LOCK_MS = 15 * 60 * 1000;

/** @type {Map<string, { failures: number, lockedUntil: number, firstFailureAt: number }>} */
const attempts = new Map();
/** @type {Map<string, { failures: number, lockedUntil: number, firstFailureAt: number }>} */
const userTotals = new Map();

function normalizeUser(username) {
    return String(username || '').trim().toLowerCase();
}

function normalizeKey(username, ip = '') {
    const user = normalizeUser(username);
    if (!user) return '';
    return `${user}|${String(ip || '').trim()}`;
}

function getBucket(map, key, windowMs) {
    if (!key) return null;
    const now = Date.now();
    let entry = map.get(key);
    if (entry && now - entry.firstFailureAt > windowMs && now >= entry.lockedUntil) {
        map.delete(key);
        entry = null;
    }
    return { key, entry, now };
}

function isLocked(username, ip = '') {
    const user = normalizeUser(username);
    const pair = getBucket(attempts, normalizeKey(username, ip), FAILURE_WINDOW_MS);
    const globalState = getBucket(userTotals, user, GLOBAL_WINDOW_MS);

    let maxLockedUntil = 0;
    const now = Date.now();
    if (pair && pair.entry && now < pair.entry.lockedUntil) {
        maxLockedUntil = Math.max(maxLockedUntil, pair.entry.lockedUntil);
    }
    if (globalState && globalState.entry && now < globalState.entry.lockedUntil) {
        maxLockedUntil = Math.max(maxLockedUntil, globalState.entry.lockedUntil);
    }
    if (maxLockedUntil > now) {
        return { locked: true, retryAfterSec: Math.ceil((maxLockedUntil - now) / 1000) };
    }
    return { locked: false };
}

function recordFailure(username, ip = '') {
    const user = normalizeUser(username);
    const pair = getBucket(attempts, normalizeKey(username, ip), FAILURE_WINDOW_MS);
    if (pair) {
        const entry = pair.entry || { failures: 0, lockedUntil: 0, firstFailureAt: pair.now };
        entry.failures += 1;
        if (entry.failures >= MAX_FAILURES) {
            const lockMultiplier = Math.min(entry.failures - MAX_FAILURES + 1, 8);
            entry.lockedUntil = pair.now + BASE_LOCK_MS * lockMultiplier;
        }
        attempts.set(pair.key, entry);
    }

    const globalState = getBucket(userTotals, user, GLOBAL_WINDOW_MS);
    if (globalState) {
        const entry = globalState.entry || { failures: 0, lockedUntil: 0, firstFailureAt: globalState.now };
        entry.failures += 1;
        if (entry.failures >= GLOBAL_MAX_FAILURES) {
            entry.lockedUntil = globalState.now + GLOBAL_LOCK_MS;
            // Reset count so one typo after the global lock expires doesn't immediately re-lock.
            entry.failures = 0;
            entry.firstFailureAt = entry.lockedUntil;
        }
        userTotals.set(globalState.key, entry);
    }
}

function clearFailures(username, ip = '') {
    const key = normalizeKey(username, ip);
    if (key) attempts.delete(key);
}

module.exports = {
    isLocked,
    recordFailure,
    clearFailures,
    MAX_FAILURES,
    BASE_LOCK_MS,
    GLOBAL_MAX_FAILURES,
    GLOBAL_LOCK_MS
};
