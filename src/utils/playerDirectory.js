import { collection, doc, endAt, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, startAt, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '../firebase';

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

/**
 * Normalizes a raw username input (trims whitespace, strips leading @, lowercases).
 */
export const normalizeUsername = (raw) =>
    String(raw || '').trim().replace(/^@+/, '').toLowerCase();

/**
 * Validates a username against length (3-20) and allowed characters (letters, numbers, underscores).
 * @returns {{ valid: boolean, username: string, usernameLower: string, error?: string }}
 */
export const validateUsername = (raw) => {
    const cleaned = String(raw || '').trim().replace(/^@+/, '');
    const usernameLower = cleaned.toLowerCase();

    if (!cleaned) {
        return { valid: false, username: '', usernameLower: '', error: 'Username is required.' };
    }
    if (cleaned.length < 3 || cleaned.length > 20) {
        return { valid: false, username: cleaned, usernameLower, error: 'Username must be 3 to 20 characters.' };
    }
    if (!USERNAME_REGEX.test(cleaned)) {
        return { valid: false, username: cleaned, usernameLower, error: 'Use only letters, numbers, and underscores.' };
    }
    return { valid: true, username: cleaned, usernameLower };
};

/**
 * Checks whether a normalized username is available (or already owned by currentPlayerId).
 */
export const isUsernameAvailable = async (rawUsername, currentPlayerId = null) => {
    const { valid, usernameLower, error } = validateUsername(rawUsername);
    if (!valid) return { available: false, usernameLower, error };

    const snap = await getDoc(doc(db, 'usernames', usernameLower));
    if (!snap.exists()) return { available: true, usernameLower };

    const data = snap.data();
    const ownedBySamePlayer = Boolean(currentPlayerId && data?.playerId && data?.playerId === currentPlayerId);
    return {
        available: ownedBySamePlayer,
        usernameLower,
        error: ownedBySamePlayer ? undefined : 'This username is already taken.'
    };
};

/**
 * Atomically claims `usernames/{usernameLower}` and publishes the public-safe
 * `publicPlayers/{playerId}` directory document inside a Firestore transaction.
 * Never stores private user fields (email, phone, dob, password).
 */
export const claimUsernameAndPublishPublicPlayer = async ({
    user,
    playerId,
    displayName,
    username: rawUsername,
    profilePhotoUrl = null,
    previousUsername = null
}) => {
    if (!user?.uid) throw new Error('AUTH_REQUIRED');
    if (!playerId) throw new Error('PLAYER_ID_REQUIRED');

    const validation = validateUsername(rawUsername);
    if (!validation.valid) {
        throw new Error(validation.error || 'Invalid username.');
    }

    const { username, usernameLower } = validation;
    const prevLower = previousUsername ? normalizeUsername(previousUsername) : null;
    const cleanDisplayName = String(displayName || '').trim() || username;

    await runTransaction(db, async (tx) => {
        const usernameRef = doc(db, 'usernames', usernameLower);
        const usernameSnap = await tx.get(usernameRef);

        if (usernameSnap.exists()) {
            const existing = usernameSnap.data();
            if (existing?.playerId !== playerId) {
                throw new Error('USERNAME_TAKEN');
            }
        }

        if (prevLower && prevLower !== usernameLower) {
            const prevRef = doc(db, 'usernames', prevLower);
            const prevSnap = await tx.get(prevRef);
            if (prevSnap.exists() && prevSnap.data()?.playerId === playerId) {
                tx.delete(prevRef);
            }
        }

        tx.set(usernameRef, {
            username,
            usernameLower,
            playerId,
            updatedAt: serverTimestamp()
        });

        const publicPlayerRef = doc(db, 'publicPlayers', playerId);
        tx.set(publicPlayerRef, {
            playerId,
            displayName: cleanDisplayName,
            username,
            usernameLower,
            profilePhotoUrl: profilePhotoUrl || null,
            profileCompleted: true,
            searchable: true,
            updatedAt: serverTimestamp()
        }, { merge: true });
    });

    return { username, usernameLower };
};

/**
 * Searches for a registered player by exact username using `usernames/{usernameLower}`
 * and `publicPlayers/{playerId}`. Never exposes private PII.
 */
export const searchRegisteredPlayerByUsername = async (rawUsername) => {
    if (!auth.currentUser) {
        return { found: false, error: 'Please sign in to search registered players.' };
    }
    const { valid, usernameLower, error } = validateUsername(rawUsername);
    if (!valid) {
        return { found: false, error };
    }

    const usernameSnap = await getDoc(doc(db, 'usernames', usernameLower));
    if (!usernameSnap.exists()) {
        return { found: false, error: 'No registered player found with this username.' };
    }

    const playerId = usernameSnap.data()?.playerId;
    if (!playerId) {
        return { found: false, error: 'No registered player found with this username.' };
    }

    const publicSnap = await getDoc(doc(db, 'publicPlayers', playerId));
    if (!publicSnap.exists() || !publicSnap.data()?.searchable) {
        return { found: false, error: 'This player profile is not publicly searchable.' };
    }

    const data = publicSnap.data();
    return {
        found: true,
        player: {
            id: playerId,
            name: data.displayName || data.username || 'Player',
            displayName: data.displayName || null,
            username: data.username || null,
            city: data.city || data.cityName || null,
            village: data.village || null,
            profilePhotoUrl: data.profilePhotoUrl || null,
            isVerified: true,
            isPublicProfile: true
        }
    };
};

/**
 * Prefix-searches `publicPlayers` by `usernameLower` for live autocomplete suggestions.
 * Uses a bounded query (`limit <= 8`) on public-safe fields only (no PII).
 */
export const searchRegisteredPlayersByPrefix = async (rawPrefix, maxResults = 8) => {
    if (!auth.currentUser) return [];
    const prefix = normalizeUsername(rawPrefix);
    if (!prefix) return [];

    const safeLimit = Math.min(Math.max(1, Number(maxResults) || 8), 10);
    const q = query(
        collection(db, 'publicPlayers'),
        where('searchable', '==', true),
        orderBy('usernameLower'),
        startAt(prefix),
        endAt(`${prefix}\uf8ff`),
        limit(safeLimit)
    );

    const snap = await getDocs(q);
    const matches = [];
    snap.forEach((docSnap) => {
        const data = docSnap.data();
        const id = data?.playerId || docSnap.id;
        if (!id || data?.searchable !== true) return;
        matches.push({
            id,
            name: data.displayName || data.username || 'Player',
            displayName: data.displayName || null,
            username: data.username || null,
            city: data.city || data.cityName || null,
            village: data.village || null,
            profilePhotoUrl: data.profilePhotoUrl || null,
            isVerified: true,
            isPublicProfile: true
        });
    });
    return matches;
};

/**
 * Fetches a bounded page (`limit <= 10`) of searchable registered players from `publicPlayers`,
 * ordered by `usernameLower`. Supports optional prefix filtering and `startAfter` cursor pagination.
 */
export const fetchPublicPlayersPage = async ({ pageSize = 10, cursor = null, prefix = '' } = {}) => {
    if (!auth.currentUser) {
        return { players: [], nextCursor: null, hasMore: false };
    }

    const safeLimit = Math.min(Math.max(1, Number(pageSize) || 10), 10);
    const normalizedPrefix = normalizeUsername(prefix);
    const constraints = [where('searchable', '==', true), orderBy('usernameLower')];

    if (normalizedPrefix) {
        if (cursor) {
            constraints.push(startAfter(cursor));
        } else {
            constraints.push(startAt(normalizedPrefix));
        }
        constraints.push(endAt(`${normalizedPrefix}\uf8ff`));
    } else if (cursor) {
        constraints.push(startAfter(cursor));
    }

    constraints.push(limit(safeLimit));

    const q = query(collection(db, 'publicPlayers'), ...constraints);
    const snap = await getDocs(q);
    const players = [];

    snap.forEach((docSnap) => {
        const data = docSnap.data();
        const id = data?.playerId || docSnap.id;
        if (!id || data?.searchable !== true) return;
        players.push({
            id,
            name: data.displayName || data.username || 'Player',
            displayName: data.displayName || null,
            username: data.username || null,
            city: data.city || data.cityName || null,
            village: data.village || null,
            profilePhotoUrl: data.profilePhotoUrl || null,
            isVerified: true,
            isPublicProfile: true
        });
    });

    const nextCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    const hasMore = snap.docs.length === safeLimit;

    return { players, nextCursor, hasMore };
};

/**
 * Normalizes a phone number to its last 10 digits and looks up a registered
 * StreetScorer user via the authenticated server-side Cloud Function.
 * Never reads private `users` or `players` collections directly from the client.
 */
export const lookupRegisteredPlayerByPhone = async (rawPhone) => {
    if (!auth.currentUser) {
        return { found: false, error: 'Please sign in to look up registered players.' };
    }
    const normalized = String(rawPhone || '').replace(/\D/g, '').slice(-10);
    if (normalized.length !== 10) {
        return { found: false, error: 'Enter a valid 10-digit phone number.' };
    }

    try {
        const callable = httpsCallable(functions, 'lookupRegisteredPlayerByPhone');
        const response = await callable({ phoneNumber: normalized });
        const result = response?.data;
        if (!result?.found || !result?.player?.id) {
            return { found: false, error: 'No registered user found with this phone number.' };
        }
        return {
            found: true,
            player: {
                id: result.player.id,
                name: result.player.name || result.player.username || 'Player',
                username: result.player.username || null,
                profilePhotoUrl: result.player.profilePhotoUrl || null,
                memberUid: result.player.memberUid || null,
                isVerified: true,
                isPublicProfile: true
            }
        };
    } catch (err) {
        const code = String(err?.code || '');
        if (code.includes('not-found') || code.includes('unavailable') || code.includes('internal')) {
            return {
                found: false,
                error: 'Phone lookup service is not deployed or unavailable. Use Search Registered Players (username) instead.'
            };
        }
        return {
            found: false,
            error: err?.message || 'No registered user found with this phone number.'
        };
    }
};
