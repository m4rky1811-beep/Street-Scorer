import { openDB } from 'idb';
import { syncTournament, syncMatch, syncPlayer, syncTeam, deleteTeamFromCloud, fetchPlayerById, fetchPlayerByUserUid } from './syncService';
import { auth } from '../firebase';

const ensureOwnerUid = (data) => {
    if (data && !data.ownerUid && auth.currentUser) {
        data.ownerUid = auth.currentUser.uid;
    }
    return data;
};

const GUEST_DB_NAME = 'StreetScorerDB';
const DB_VERSION = 7;

let activeScope = null; // null = guest mode, string = authenticated Firebase UID
let scopeEpoch = 0;
let activeDbName = GUEST_DB_NAME;
let dbPromise = null;

const getDbNameForScope = (uid) => (uid ? `${GUEST_DB_NAME}_${uid}` : GUEST_DB_NAME);

export const getScopeEpoch = () => scopeEpoch;
export const getActiveScope = () => activeScope;

const clearDirtyFlag = async (storeName, id, syncedSnapshot, expectedEpoch, targetDb) => {
    if (expectedEpoch !== scopeEpoch || !targetDb) return;
    const latest = await targetDb.get(storeName, id);
    if (expectedEpoch !== scopeEpoch) return;
    if (latest && (latest.isDirty === 1 || latest.isDirty === true)) {
        const changedLocally = JSON.stringify({ ...latest, isDirty: 0 }) !== JSON.stringify({ ...syncedSnapshot, isDirty: 0 });
        if (!changedLocally) {
            await targetDb.put(storeName, { ...latest, isDirty: 0 });
        }
    }
};

export const setDatabaseScope = async (uid = null) => {
    const nextScope = uid || null;
    if (nextScope === activeScope && dbPromise) {
        return await initDB();
    }

    if (nextScope !== activeScope) {
        scopeEpoch += 1;
        const prevPromise = dbPromise;
        dbPromise = null;
        activeScope = nextScope;
        activeDbName = getDbNameForScope(nextScope);

        if (prevPromise) {
            try {
                const prevDb = await prevPromise;
                if (prevDb && typeof prevDb.close === 'function') {
                    prevDb.close();
                }
            } catch (err) {
                console.warn("[DB] Error closing previous database:", err);
            }
        }
    }

    return await initDB();
};

export const checkDatabaseReady = async () => {
    try {
        await initDB();
        return true;
    } catch (e) {
        console.error("DB check error:", e);
        return false;
    }
};

const upgradeDatabaseSchema = (db, oldVersion, newVersion, tx) => {
    // Version 1-2-3 setup
    if (!db.objectStoreNames.contains('teams')) {
        const teamStore = db.createObjectStore('teams', { keyPath: 'id' });
        teamStore.createIndex('name', 'name', { unique: false });
    }
    if (!db.objectStoreNames.contains('matches')) {
        const matchStore = db.createObjectStore('matches', { keyPath: 'id' });
        matchStore.createIndex('date', 'date', { unique: false });
        matchStore.createIndex('status', 'status', { unique: false });
        matchStore.createIndex('tournamentId', 'tournamentId', { unique: false });
    }
    if (!db.objectStoreNames.contains('history')) {
        db.createObjectStore('history', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('auctions')) {
        db.createObjectStore('auctions', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('tournaments')) {
        db.createObjectStore('tournaments', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('grounds')) {
        const groundStore = db.createObjectStore('grounds', { keyPath: 'id' });
        groundStore.createIndex('city', 'city', { unique: false });
    }

    // Version 4: players registry + ownerUid indexes
    if (!db.objectStoreNames.contains('players')) {
        const playerStore = db.createObjectStore('players', { keyPath: 'id' });
        playerStore.createIndex('name', 'name', { unique: false });
        playerStore.createIndex('ownerUid', 'ownerUid', { unique: false });
    }

    // Version 6: phoneNumber index for players
    if (db.objectStoreNames.contains('players')) {
        const playerStore = tx.objectStore('players');
        if (!playerStore.indexNames.contains('phoneNumber')) {
            playerStore.createIndex('phoneNumber', 'phoneNumber', { unique: true });
        }
    }
    // Ensure all main stores have ownerUid index
    ['teams', 'matches', 'tournaments', 'players'].forEach(storeName => {
        if (db.objectStoreNames.contains(storeName)) {
            const store = tx.objectStore(storeName);
            if (!store.indexNames.contains('ownerUid')) {
                store.createIndex('ownerUid', 'ownerUid', { unique: false });
            }
        }
    });
};

const openLegacyGuestDB = () => openDB(GUEST_DB_NAME, DB_VERSION, {
    upgrade: upgradeDatabaseSchema,
    blocked() {
        console.warn('Legacy database upgrade blocked by another connection');
    },
    blocking() {
        console.warn('Legacy database connection is blocking an upgrade in another tab');
    }
});

/**
 * Non-destructive one-time copy of pre-Phase-3 records owned by `uid`
 * from legacy `StreetScorerDB` into `StreetScorerDB_${uid}`.
 */
export const recoverLegacyAccountData = async (uid) => {
    if (!uid) return false;
    const recoveryKey = `legacy_recovery_v1_${uid}`;
    try {
        if (localStorage.getItem(recoveryKey) === 'done') return true;
    } catch {
        // Proceed if localStorage is unavailable
    }

    const runEpoch = scopeEpoch;
    if (activeScope !== uid) return false;

    let legacyDb = null;
    try {
        const targetDb = await initDB();
        if (runEpoch !== scopeEpoch || activeScope !== uid) return false;

        legacyDb = await openLegacyGuestDB();
        if (runEpoch !== scopeEpoch || activeScope !== uid) return false;

        const stores = ['players', 'teams', 'matches', 'tournaments'];
        for (const storeName of stores) {
            if (runEpoch !== scopeEpoch || activeScope !== uid) return false;
            if (!legacyDb.objectStoreNames.contains(storeName) || !targetDb.objectStoreNames.contains(storeName)) {
                continue;
            }

            const legacyItems = await legacyDb.getAll(storeName);
            if (runEpoch !== scopeEpoch || activeScope !== uid) return false;

            const ownedItems = (legacyItems || []).filter(item => item && item.ownerUid === uid);
            for (const item of ownedItems) {
                if (runEpoch !== scopeEpoch || activeScope !== uid) return false;
                const existing = await targetDb.get(storeName, item.id);
                if (runEpoch !== scopeEpoch || activeScope !== uid) return false;
                if (!existing) {
                    await targetDb.put(storeName, item);
                }
            }
        }

        if (runEpoch !== scopeEpoch || activeScope !== uid) return false;
        try {
            localStorage.setItem(recoveryKey, 'done');
        } catch {
            // Ignore storage write errors
        }
        return true;
    } catch (err) {
        console.error("[DB] Legacy account recovery failed:", err);
        return false;
    } finally {
        if (legacyDb && typeof legacyDb.close === 'function') {
            legacyDb.close();
        }
    }
};

/**
 * Read-only inspection of unowned guest records in the original `StreetScorerDB`
 * without changing `activeScope`, `activeDbName`, or `scopeEpoch`.
 */
export const getGuestUnlinkedData = async () => {
    const empty = { players: [], teams: [], matches: [], tournaments: [] };
    let legacyDb = null;
    try {
        legacyDb = await openLegacyGuestDB();
        const result = { ...empty };
        for (const storeName of ['players', 'teams', 'matches', 'tournaments']) {
            if (!legacyDb.objectStoreNames.contains(storeName)) continue;
            const items = await legacyDb.getAll(storeName);
            result[storeName] = (items || []).filter(item => {
                if (!item || item.ownerUid) return false;
                if (storeName === 'players' && item.userUid && item.userUid !== activeScope) return false;
                return true;
            });
        }
        return result;
    } catch (err) {
        console.warn("[DB] Failed to inspect guest database:", err);
        return empty;
    } finally {
        if (legacyDb && typeof legacyDb.close === 'function') {
            legacyDb.close();
        }
    }
};

/**
 * Explicitly copies unowned guest records from `StreetScorerDB` into `StreetScorerDB_${uid}`.
 * Never deletes from `StreetScorerDB` and never overwrites existing records in the target DB.
 */
export const migrateGuestDataToAccount = async (uid, claimedPlayerId = null) => {
    if (!uid || activeScope !== uid) return { ok: false, claimedPlayerId: null };
    const runEpoch = scopeEpoch;

    let legacyDb = null;
    let verifiedClaimedId = null;
    try {
        const targetDb = await initDB();
        if (runEpoch !== scopeEpoch || activeScope !== uid) {
            return { ok: false, claimedPlayerId: null };
        }

        legacyDb = await openLegacyGuestDB();
        if (runEpoch !== scopeEpoch || activeScope !== uid) {
            return { ok: false, claimedPlayerId: null };
        }

        const stores = ['players', 'teams', 'matches', 'tournaments'];
        for (const storeName of stores) {
            if (runEpoch !== scopeEpoch || activeScope !== uid) {
                return { ok: false, claimedPlayerId: null };
            }
            if (!legacyDb.objectStoreNames.contains(storeName) || !targetDb.objectStoreNames.contains(storeName)) {
                continue;
            }

            const legacyItems = await legacyDb.getAll(storeName);
            if (runEpoch !== scopeEpoch || activeScope !== uid) {
                return { ok: false, claimedPlayerId: null };
            }

            const unowned = (legacyItems || []).filter(item => item && !item.ownerUid);
            for (const item of unowned) {
                if (runEpoch !== scopeEpoch || activeScope !== uid) {
                    return { ok: false, claimedPlayerId: null };
                }
                if (storeName === 'players' && item.userUid && item.userUid !== uid) {
                    continue;
                }

                const existing = await targetDb.get(storeName, item.id);
                if (runEpoch !== scopeEpoch || activeScope !== uid) {
                    return { ok: false, claimedPlayerId: null };
                }

                if (!existing) {
                    const migrated = {
                        ...item,
                        ownerUid: uid,
                        isDirty: 1
                    };
                    if (storeName === 'players' && claimedPlayerId && item.id === claimedPlayerId) {
                        migrated.userUid = uid;
                        verifiedClaimedId = item.id;
                    }
                    await targetDb.put(storeName, migrated);
                } else if (
                    storeName === 'players' &&
                    claimedPlayerId &&
                    item.id === claimedPlayerId &&
                    (!existing.userUid || existing.userUid === uid)
                ) {
                    verifiedClaimedId = existing.id;
                }
            }
        }

        if (runEpoch !== scopeEpoch || activeScope !== uid) {
            return { ok: false, claimedPlayerId: null };
        }
        return { ok: true, claimedPlayerId: verifiedClaimedId };
    } catch (err) {
        console.error("[DB] Guest migration failed:", err);
        throw err;
    } finally {
        if (legacyDb && typeof legacyDb.close === 'function') {
            legacyDb.close();
        }
    }
};

export const initDB = async () => {
    const openEpoch = scopeEpoch;
    const targetDbName = activeDbName;

    if (dbPromise) {
        try {
            const db = await dbPromise;
            if (openEpoch !== scopeEpoch) {
                return await initDB();
            }
            return db;
        } catch (e) {
            console.error("DB init error:", e);
            if (openEpoch === scopeEpoch) {
                dbPromise = null;
            }
        }
    }

    const currentOpenPromise = openDB(targetDbName, DB_VERSION, {
        upgrade: upgradeDatabaseSchema,
        blocked() {
            console.warn('Database upgrade blocked by another connection');
        },
        blocking() {
            console.warn('Database connection is blocking an upgrade in another tab');
        },
        terminated() {
            console.error('Database connection terminated unexpectedly');
            if (openEpoch === scopeEpoch) {
                dbPromise = null;
            }
        },
    });

    dbPromise = currentOpenPromise;

    try {
        const db = await currentOpenPromise;
        if (openEpoch !== scopeEpoch) {
            if (db && typeof db.close === 'function') {
                db.close();
            }
            return await initDB();
        }
        // One-time fix for boolean isDirty keys (which are invalid for index queries)
        setTimeout(() => fixOldDirtyKeys(db, openEpoch), 1000);
        return db;
    } catch (err) {
        console.error("Failed to initialize database:", err);
        if (openEpoch === scopeEpoch) {
            dbPromise = null;
        }
        throw new Error("DATABASE_NOT_READY");
    }
};

const fixOldDirtyKeys = async (db, expectedEpoch) => {
    if (expectedEpoch !== scopeEpoch || !db) return;
    const stores = ['teams', 'matches', 'tournaments', 'players'];
    console.log("[DB] Checking for legacy boolean isDirty keys...");
    try {
        for (const storeName of stores) {
            if (expectedEpoch !== scopeEpoch) return;
            if (!db.objectStoreNames.contains(storeName)) continue;
            const tx = db.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            const all = await store.getAll();
            for (const item of all) {
                if (expectedEpoch !== scopeEpoch) return;
                if (item.isDirty === true) {
                    console.log(`[DB] Migrating isDirty: true -> 1 for ${storeName} item ${item.id}`);
                    await store.put({ ...item, isDirty: 1 });
                } else if (item.isDirty === false) {
                    await store.put({ ...item, isDirty: 0 });
                }
            }
            await tx.done;
        }
        console.log("[DB] isDirty key migration complete.");
    } catch (err) {
        if (expectedEpoch === scopeEpoch) {
            console.warn("[DB] isDirty key migration skipped:", err?.message || err);
        }
    }
};

export const teamsDB = {
    async getAll() {
        try {
            const db = await initDB();
            return await db.getAll('teams');
        } catch (err) {
            console.error("DB GetAll Teams Error:", err);
            throw err;
        }
    },
    async add(team, skipSync = false) {
        try {
            ensureOwnerUid(team);
            team.isDirty = !skipSync ? 1 : 0;
            const db = await initDB();
            const writeEpoch = scopeEpoch;
            const snapshot = { ...team };
            const result = await db.add('teams', team);
            if (!skipSync) {
                syncTeam(team).then((synced) => {
                    if (synced === true && writeEpoch === scopeEpoch) {
                        clearDirtyFlag('teams', team.id, snapshot, writeEpoch, db).catch(() => { });
                    }
                }).catch(() => { });
            }
            return result;
        } catch (err) {
            console.error("DB Add Team Error:", err);
            throw err;
        }
    },
    async update(team, skipSync = false) {
        try {
            ensureOwnerUid(team);
            const db = await initDB();
            const writeEpoch = scopeEpoch;
            team.isDirty = !skipSync ? 1 : 0;
            const snapshot = { ...team };
            const result = await db.put('teams', team);
            if (!skipSync) {
                syncTeam(team).then((synced) => {
                    if (synced === true && writeEpoch === scopeEpoch) {
                        clearDirtyFlag('teams', team.id, snapshot, writeEpoch, db).catch(() => { });
                    }
                }).catch(() => { });
            }
            return result;
        } catch (err) {
            console.error("DB Update Team Error:", err);
            throw err;
        }
    },
    async delete(id) {
        try {
            const db = await initDB();
            const existing = await db.get('teams', id);
            const uid = auth.currentUser?.uid;
            if (uid && existing && (!existing.ownerUid || existing.ownerUid !== uid)) {
                throw new Error("Only the team owner can delete this team.");
            }
            if (uid && existing && existing.ownerUid === uid) {
                await deleteTeamFromCloud(id, existing.inviteToken);
            }
            return await db.delete('teams', id);
        } catch (err) {
            console.error("DB Delete Team Error:", err);
            throw err;
        }
    }
};

export const playersDB = {
    async getAll() {
        try {
            const db = await initDB();
            return await db.getAll('players');
        } catch (err) {
            console.error("DB GetAll Players Error:", err);
            throw err;
        }
    },
    async getById(id) {
        try {
            const db = await initDB();
            return await db.get('players', id);
        } catch (err) {
            console.error("DB Get Player Error:", err);
            throw err;
        }
    },
    async save(player, skipSync = false) {
        try {
            ensureOwnerUid(player);
            player.isDirty = !skipSync ? 1 : 0;
            const db = await initDB();
            const writeEpoch = scopeEpoch;
            const snapshot = { ...player };
            const result = await db.put('players', player);
            if (!skipSync) {
                syncPlayer(player).then((synced) => {
                    if (synced === true && writeEpoch === scopeEpoch) {
                        clearDirtyFlag('players', player.id, snapshot, writeEpoch, db).catch(() => { });
                    }
                }).catch(() => { });
            }
            return result;
        } catch (err) {
            console.error("DB Save Player Error:", err);
            throw err;
        }
    },
    async getByPhoneNumber(phone) {
        try {
            if (!phone) return null;
            // Normalization: 10-digit numeric string
            const normalized = phone.replace(/\D/g, '').slice(-10);
            if (normalized.length !== 10) return null;

            const db = await initDB();
            return await db.getFromIndex('players', 'phoneNumber', normalized);
        } catch (err) {
            console.error("DB Get By Phone Error:", err);
            throw err;
        }
    },
    async getByUserUid(userUid) {
        try {
            if (!userUid) return null;
            const db = await initDB();
            const allPlayers = await db.getAll('players');
            return allPlayers.find(p => p && p.userUid === userUid) || null;
        } catch (err) {
            console.error("DB Get By UserUid Error:", err);
            throw err;
        }
    },
    async resolveForUser(user, userProfile) {
        if (!user?.uid) return null;
        const resolveEpoch = scopeEpoch;

        // 1. Primary: direct linkedPlayerId on userProfile
        if (userProfile?.linkedPlayerId) {
            let byId = await playersDB.getById(userProfile.linkedPlayerId);
            if (resolveEpoch !== scopeEpoch) return null;
            if (!byId) {
                try {
                    const cloudPlayer = await fetchPlayerById(userProfile.linkedPlayerId);
                    if (resolveEpoch !== scopeEpoch) return null;
                    if (cloudPlayer && (!cloudPlayer.userUid || cloudPlayer.userUid === user.uid)) {
                        await playersDB.save({ ...cloudPlayer, isDirty: 0 }, true);
                        byId = cloudPlayer;
                    }
                } catch {
                    // Offline or fetch error; fall through safely
                }
            }
            if (byId && (!byId.userUid || byId.userUid === user.uid)) {
                return byId;
            }
        }

        // 2. Secondary: local or cloud player with matching userUid
        const byUid = await playersDB.getByUserUid(user.uid);
        if (resolveEpoch !== scopeEpoch) return null;
        if (byUid) return byUid;

        try {
            const cloudByUid = await fetchPlayerByUserUid(user.uid);
            if (resolveEpoch !== scopeEpoch) return null;
            if (cloudByUid && cloudByUid.userUid === user.uid) {
                await playersDB.save({ ...cloudByUid, isDirty: 0 }, true);
                return cloudByUid;
            }
        } catch {
            // Offline or fetch error; fall through safely
        }

        // 3. Legacy fallback: phone number (only if unclaimed or owned by this user)
        const mobile = userProfile?.mobileNumber || user?.phoneNumber;
        if (mobile) {
            const byPhone = await playersDB.getByPhoneNumber(mobile);
            if (resolveEpoch !== scopeEpoch) return null;
            if (byPhone && (!byPhone.userUid || byPhone.userUid === user.uid)) {
                return byPhone;
            }
        }

        return null;
    }
};

export const matchesDB = {
    async getAll() {
        try {
            const db = await initDB();
            return await db.getAll('matches');
        } catch (err) {
            console.error("DB GetAll Matches Error:", err);
            throw err;
        }
    },
    async getById(id) {
        try {
            const db = await initDB();
            return await db.get('matches', id);
        } catch (err) {
            console.error("DB Get Match Error:", err);
            throw err;
        }
    },
    async save(match, skipSync = false) {
        try {
            ensureOwnerUid(match);
            match.isDirty = !skipSync ? 1 : 0;
            match.isPublic = true; // Ensure matches are viewable in LiveViewer
            const db = await initDB();
            const writeEpoch = scopeEpoch;
            const snapshot = { ...match };
            const result = await db.put('matches', match);

            // Mirroring: Sync to cloud
            if (!skipSync) {
                syncMatch(match).then((synced) => {
                    if (synced === true && writeEpoch === scopeEpoch) {
                        clearDirtyFlag('matches', match.id, snapshot, writeEpoch, db).catch(() => { });
                    }
                }).catch(() => { });
            }

            // Career Stats: Recompute player profiles whenever a completed match is saved
            if (match.status === 'COMPLETED') {
                const statsEpoch = scopeEpoch;
                import('./playerStats').then(m => {
                    if (statsEpoch !== scopeEpoch) return;
                    const playerIds = m.getMatchPlayerIds(match);
                    m.recomputePlayersCareerStats(playerIds, statsEpoch);
                }).catch(() => { });
            }

            return result;
        } catch (err) {
            console.error("DB Save Match Error:", err);
            throw err;
        }
    },
    async delete(id) {
        try {
            const db = await initDB();
            const match = await db.get('matches', id);

            await db.delete('matches', id);

            // If it was a completed match, recompute affected players
            if (match && match.status === 'COMPLETED') {
                const statsEpoch = scopeEpoch;
                import('./playerStats').then(m => {
                    if (statsEpoch !== scopeEpoch) return;
                    const playerIds = m.getMatchPlayerIds(match);
                    m.recomputePlayersCareerStats(playerIds, statsEpoch);
                }).catch(() => { });
            }
            return true;
        } catch (err) {
            console.error("DB Delete Match Error:", err);
            throw err;
        }
    }
};

export const tournamentsDB = {
    async getAll() {
        try {
            const db = await initDB();
            return await db.getAll('tournaments');
        } catch (err) {
            console.error("DB GetAll Tournaments Error:", err);
            throw err;
        }
    },
    async getById(id) {
        try {
            const db = await initDB();
            return await db.get('tournaments', id);
        } catch (err) {
            console.error("DB Get Tournament Error:", err);
            throw err;
        }
    },
    async save(tournament, skipSync = false) {
        try {
            ensureOwnerUid(tournament);
            tournament.isDirty = !skipSync ? 1 : 0;
            const db = await initDB();
            const writeEpoch = scopeEpoch;
            const snapshot = { ...tournament };
            const result = await db.put('tournaments', tournament);

            // Mirroring: Sync tournament metadata, fixtures, and standings
            if (!skipSync) {
                syncTournament(tournament).then((synced) => {
                    if (synced === true && writeEpoch === scopeEpoch) {
                        clearDirtyFlag('tournaments', tournament.id, snapshot, writeEpoch, db).catch(() => { });
                    }
                }).catch(() => { });
            }

            return result;
        } catch (err) {
            console.error("DB Save Tournament Error:", err);
            throw err;
        }
    },
    async delete(id) {
        try {
            const db = await initDB();
            return await db.delete('tournaments', id);
        } catch (err) {
            console.error("DB Delete Tournament Error:", err);
            throw err;
        }
    }
};

export const auctionsDB = {
    async get() {
        try {
            const db = await initDB();
            const all = await db.getAll('auctions');
            return all[0] || null; // We only store one active auction for now
        } catch (err) {
            console.error("DB Get Auction Error:", err);
            throw err;
        }
    },
    async save(auction) {
        try {
            const db = await initDB();
            // Clear existing and add new to keep only one active
            const tx = db.transaction('auctions', 'readwrite');
            await tx.store.clear();
            await tx.store.put(auction);
            await tx.done;
            return auction;
        } catch (err) {
            console.error("DB Save Auction Error:", err);
            throw err;
        }
    },
    async delete() {
        try {
            const db = await initDB();
            const tx = db.transaction('auctions', 'readwrite');
            await tx.store.clear();
            await tx.done;
        } catch (err) {
            console.error("DB Delete Auction Error:", err);
            throw err;
        }
    }
};

export const groundsDB = {
    async getAll() {
        const db = await initDB();
        return db.getAll('grounds');
    },
    async save(ground) {
        const db = await initDB();
        return db.put('grounds', ground);
    },
    async delete(id) {
        const db = await initDB();
        return db.delete('grounds', id);
    }
};

export const resetAllData = async () => {
    try {
        const db = await initDB();
        const stores = ['teams', 'matches', 'history', 'auctions', 'tournaments', 'players', 'grounds'];
        const tx = db.transaction(stores, 'readwrite');
        for (const storeName of stores) {
            if (db.objectStoreNames.contains(storeName)) {
                await tx.objectStore(storeName).clear();
            }
        }
        await tx.done;
    } catch (err) {
        console.error("DB Reset Error:", err);
        throw err;
    }
};

const toTimestampMs = (value) => {
    if (!value) return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (typeof value?.toMillis === 'function') return value.toMillis();
    if (typeof value === 'string') {
        const parsed = Date.parse(value);
        return Number.isNaN(parsed) ? 0 : parsed;
    }
    return 0;
};

const shouldKeepLocalRecord = (localItem, cloudItem) => {
    if (!localItem) return false;
    const isLocalDirty = localItem.isDirty === 1 || localItem.isDirty === true;
    const localTs = toTimestampMs(localItem.updatedAt ?? localItem.createdAt);
    const cloudTs = toTimestampMs(cloudItem?.updatedAt ?? cloudItem?.createdAt);
    if (isLocalDirty) {
        return localTs === 0 || cloudTs === 0 || localTs >= cloudTs;
    }
    return localTs > 0 && cloudTs > 0 && localTs > cloudTs;
};

export const mergeUserData = async (results) => {
    if (!results) return false;
    const mergeEpoch = scopeEpoch;
    try {
        const db = await initDB();
        if (mergeEpoch !== scopeEpoch) return false;
        const { players = [], teams = [], matches = [], tournaments = [] } = results;

        // Save cloud records to local IndexedDB while protecting newer unsynchronized local edits
        for (const p of players) {
            if (mergeEpoch !== scopeEpoch) return false;
            const local = await db.get('players', p.id);
            if (shouldKeepLocalRecord(local, p)) continue;
            p.isDirty = p.isDirty !== undefined ? p.isDirty : 0;
            await playersDB.save(p, true);
        }
        for (const t of teams) {
            if (mergeEpoch !== scopeEpoch) return false;
            const local = await db.get('teams', t.id);
            if (shouldKeepLocalRecord(local, t)) continue;
            t.isDirty = t.isDirty !== undefined ? t.isDirty : 0;
            await teamsDB.update(t, true);
        }
        for (const m of matches) {
            if (mergeEpoch !== scopeEpoch) return false;
            const local = await db.get('matches', m.id);
            if (shouldKeepLocalRecord(local, m)) continue;
            m.isDirty = m.isDirty !== undefined ? m.isDirty : 0;
            await matchesDB.save(m, true);
        }
        for (const tour of tournaments) {
            if (mergeEpoch !== scopeEpoch) return false;
            const local = await db.get('tournaments', tour.id);
            if (shouldKeepLocalRecord(local, tour)) continue;
            tour.isDirty = tour.isDirty !== undefined ? tour.isDirty : 0;
            await tournamentsDB.save(tour, true);
        }

        if (mergeEpoch !== scopeEpoch) return false;
        console.log("[DB] Merge complete:", {
            players: players.length,
            teams: teams.length,
            matches: matches.length,
            tournaments: tournaments.length
        });
        return true;
    } catch (err) {
        console.error("DB Merge Error:", err);
        throw err;
    }
};
