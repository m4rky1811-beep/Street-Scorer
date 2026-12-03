import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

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
