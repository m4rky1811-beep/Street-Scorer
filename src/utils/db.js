import { openDB } from 'idb';
import { syncTournament, syncMatch, syncPlayer, syncTeam, syncGround, deleteTeamFromCloud, deleteGroundFromCloud, deleteTournamentFromCloud, deleteMatchFromCloud, fetchPlayerById, fetchPlayerByUserUid, extractMatchParticipantIds, enqueuePendingMatchDelete, removePendingMatchDelete } from './syncService';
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
    if (latest) {
        const extraFields = storeName === 'matches' ? { cloudSynced: true } : {};
        if (latest.isDirty === 1 || latest.isDirty === true) {
            const changedLocally = JSON.stringify({ ...latest, isDirty: 0, ...extraFields }) !== JSON.stringify({ ...syncedSnapshot, isDirty: 0, ...extraFields });
            if (!changedLocally) {
                await targetDb.put(storeName, { ...latest, isDirty: 0, ...extraFields });
            } else if (storeName === 'matches' && latest.cloudSynced !== true) {
                await targetDb.put(storeName, { ...latest, cloudSynced: true });
            }
        } else if (storeName === 'matches' && latest.cloudSynced !== true) {
            await targetDb.put(storeName, { ...latest, cloudSynced: true });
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

const PUBLIC_PLAYERS_DB_NAME = 'StreetScorerPublicPlayers';

const openPublicPlayersDB = async () => {
    try {
        return await openDB(PUBLIC_PLAYERS_DB_NAME, 1, {
            upgrade(db) {
                if (!db.objectStoreNames.contains('players')) {
                    db.createObjectStore('players', { keyPath: 'id' });
                }
            }
        });
    } catch (err) {
        console.warn("[DB] Public players cache unavailable:", err?.message || err);
        return null;
    }
};

const toPublicPlayerDisplay = (player) => {
    if (!player?.id) return null;
    const name = String(player.fullName || player.name || player.displayName || '').trim();
    if (!name || /^unknown(\s+player)?$/i.test(name)) return null;
    return {
        id: player.id,
        name,
        role: player.role || player.playerRole || player.type || null,
        profilePhotoUrl: player.profilePhotoUrl || player.photoUrl || player.avatarUrl || player.imageUrl || null
    };
};

export const playersDB = {
    async getAll() {
        try {
            const db = await initDB();
            const list = await db.getAll('players');
            const publicDb = await openPublicPlayersDB();
            if (publicDb && Array.isArray(list) && list.length > 0) {
                for (const p of list) {
                    const display = toPublicPlayerDisplay(p);
                    if (display) {
                        await publicDb.put('players', display).catch(() => { });
                    }
                }
            }
            return list;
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
    async getPublicDisplayByIds(ids = []) {
        if (!Array.isArray(ids) || ids.length === 0) return {};
        const publicDb = await openPublicPlayersDB();
        if (!publicDb) return {};
        const result = {};
        for (const id of ids) {
            if (!id) continue;
            const entry = await publicDb.get('players', id).catch(() => null);
            if (entry?.name) result[id] = entry;
        }
        return result;
    },
    async save(player, skipSync = false) {
        try {
            ensureOwnerUid(player);
            player.isDirty = !skipSync ? 1 : 0;
            const db = await initDB();
            const writeEpoch = scopeEpoch;
            const snapshot = { ...player };
            const result = await db.put('players', player);
            const display = toPublicPlayerDisplay(player);
            if (display) {
                const publicDb = await openPublicPlayersDB();
                if (publicDb) {
                    await publicDb.put('players', display).catch(() => { });
                }
            }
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

const PUBLIC_TOURNAMENTS_DB_NAME = 'StreetScorerPublicTournaments';

const openPublicTournamentsDB = async () => {
    try {
        return await openDB(PUBLIC_TOURNAMENTS_DB_NAME, 1, {
            upgrade(db) {
                if (!db.objectStoreNames.contains('tournaments')) {
                    db.createObjectStore('tournaments', { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains('matches')) {
                    db.createObjectStore('matches', { keyPath: 'id' });
                }
            }
        });
    } catch (err) {
        console.warn("[DB] Public tournaments cache unavailable:", err?.message || err);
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
    async getPublicTournamentMatches() {
        try {
            const db = await initDB();
            const publicDb = await openPublicTournamentsDB();
            const localMatches = await db.getAll('matches');
            if (publicDb) {
                for (const m of localMatches || []) {
                    if (m?.id && m.tournamentId && m.ownerUid && m.isPublic !== false) {
                        const cached = await publicDb.get('matches', m.id);
                        if (!cached || toTimestampMs(m.updatedAt ?? m.createdAt ?? m.date) >= toTimestampMs(cached.updatedAt ?? cached.createdAt ?? cached.date)) {
                            await publicDb.put('matches', { ...m, isDirty: 0 }).catch(() => { });
                        }
                    }
                }
            }
            const publicMatches = publicDb ? await publicDb.getAll('matches') : [];
            const byId = new Map();
            for (const m of publicMatches || []) {
                if (m?.id) byId.set(m.id, m);
            }
            for (const m of localMatches || []) {
                if (!m?.id) continue;
                const existing = byId.get(m.id);
                if (!existing || shouldKeepLocalRecord(m, existing) || toTimestampMs(m.updatedAt ?? m.createdAt ?? m.date) >= toTimestampMs(existing.updatedAt ?? existing.createdAt ?? existing.date)) {
                    byId.set(m.id, m);
                }
            }
            return [...byId.values()];
        } catch (err) {
            console.error("DB GetPublicTournamentMatches Error:", err);
            throw err;
        }
    },
    async cachePublicMatches(cloudMatches = []) {
        if (!Array.isArray(cloudMatches)) return;
        const db = await initDB();
        const publicDb = await openPublicTournamentsDB();
        const uid = auth.currentUser?.uid || null;
        const localMatches = await db.getAll('matches');
        const localById = new Map((localMatches || []).map(item => [item.id, item]));
        const tournamentMatches = cloudMatches.filter(item => item?.id && item.tournamentId);
        const cloudIds = new Set(tournamentMatches.map(item => item.id));

        for (const m of tournamentMatches) {
            if (publicDb) {
                await publicDb.put('matches', { ...m, isDirty: 0 }).catch(() => { });
            }
            if (uid && m.ownerUid === uid) {
                const local = localById.get(m.id);
                if (!shouldKeepLocalRecord(local, m)) {
                    await db.put('matches', { ...m, isDirty: 0 }).catch(() => { });
                }
            }
        }

        if (publicDb) {
            const cachedMatches = await publicDb.getAll('matches');
            for (const cached of cachedMatches || []) {
                if (!cached?.id || cloudIds.has(cached.id)) continue;
                const local = localById.get(cached.id);
                const isLocalDirty = local && (local.isDirty === 1 || local.isDirty === true);
                if (!isLocalDirty) {
                    await publicDb.delete('matches', cached.id).catch(() => { });
                }
            }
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
            const db = await initDB();
            const existing = await db.get('matches', match.id);
            match.cloudSynced = Boolean(match.cloudSynced || existing?.cloudSynced || skipSync);
            if (!skipSync) {
                match.updatedAt = Date.now();
                try {
                    const [localPlayers, localTeams] = await Promise.all([
                        db.getAll('players'),
                        db.getAll('teams')
                    ]);
                    const playerNameById = {};
                    (localPlayers || []).forEach(p => {
                        const n = String(p?.fullName || p?.name || '').trim();
                        if (p?.id && n && !/^unknown(\s+player)?$/i.test(n)) {
                            playerNameById[p.id] = n;
                        }
                    });
                    const teamById = new Map((localTeams || []).map(t => [t.id, t]));
                    const enrichMatchTeam = (team) => {
                        if (!team) return team;
                        const storedTeam = teamById.get(team.id);
                        const nextNames = { ...(storedTeam?.playerNames || {}), ...(team.playerNames || {}) };
                        const nextPlayers = (team.players || []).map(ref => {
                            const id = typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id;
                            const refName = typeof ref === 'object' ? String(ref?.fullName || ref?.name || ref?.resolvedPlayer?.fullName || ref?.resolvedPlayer?.name || '').trim() : '';
                            const cleanRefName = refName && !/^unknown(\s+player)?$/i.test(refName) ? refName : '';
                            const resolved = cleanRefName || nextNames[id] || playerNameById[id] || '';
                            if (id && resolved) {
                                nextNames[id] = resolved;
                            }
                            if (typeof ref === 'object' && ref) {
                                return resolved ? { ...ref, id, name: resolved } : ref;
                            }
                            return resolved && id ? { id, name: resolved, role: 'player' } : ref;
                        });
                        return { ...team, players: nextPlayers, playerNames: nextNames };
                    };
                    if (match.teamA) match.teamA = enrichMatchTeam(match.teamA);
                    if (match.teamB) match.teamB = enrichMatchTeam(match.teamB);
                } catch {
                    // Best-effort player name enrichment
                }
            }
            match.isDirty = !skipSync ? 1 : 0;
            match.isPublic = match.isPublic !== false;
            match.participantPlayerIds = extractMatchParticipantIds(match);
            if (match.ownerUid) {
                removePendingMatchDelete(match.ownerUid, match.id);
            }
            const writeEpoch = scopeEpoch;
            const snapshot = { ...match };
            const result = await db.put('matches', match);

            if (match.tournamentId && match.ownerUid && match.isPublic !== false) {
                const publicDb = await openPublicTournamentsDB();
                if (publicDb) {
                    await publicDb.put('matches', { ...match, isDirty: 0 }).catch(() => { });
                }
            }

            // Keep parent tournament fixture status & matchId in sync when match starts or completes
            if (!skipSync && match.tournamentId && match.fixtureId && ['LIVE', 'COMPLETED'].includes(match.status)) {
                try {
                    const tournament = await db.get('tournaments', match.tournamentId);
                    if (writeEpoch === scopeEpoch && tournament && Array.isArray(tournament.fixtures)) {
                        let changed = false;
                        const nextFixtures = tournament.fixtures.map(fixture => {
                            if (fixture?.id !== match.fixtureId) return fixture;
                            if (fixture.status === match.status && fixture.matchId === match.id) return fixture;
                            changed = true;
                            return { ...fixture, status: match.status, matchId: match.id };
                        });
                        if (changed) {
                            await tournamentsDB.save({ ...tournament, fixtures: nextFixtures });
                        }
                    }
                } catch {
                    // Best-effort fixture status sync
                }
            }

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
            const uid = auth.currentUser?.uid || null;

            await db.delete('matches', id);
            await db.delete('history', id).catch(() => { });
            const publicDb = await openPublicTournamentsDB();
            if (publicDb) {
                await publicDb.delete('matches', id).catch(() => { });
            }
            if (uid && match?.ownerUid && match.ownerUid === uid) {
                if (match.cloudSynced === false) {
                    removePendingMatchDelete(uid, id);
                } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
                    enqueuePendingMatchDelete(uid, id);
                } else {
                    await deleteMatchFromCloud(id).catch(() => {
                        enqueuePendingMatchDelete(uid, id);
                    });
                }
            }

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
    async getPublicAll() {
        try {
            const db = await initDB();
            const publicDb = await openPublicTournamentsDB();
            const localTours = await db.getAll('tournaments');
            if (publicDb) {
                for (const tour of localTours || []) {
                    if (tour?.id && tour.ownerUid && tour.isPublic !== false) {
                        const cached = await publicDb.get('tournaments', tour.id);
                        if (!cached || toTimestampMs(tour.updatedAt ?? tour.createdAt) >= toTimestampMs(cached.updatedAt ?? cached.createdAt)) {
                            await publicDb.put('tournaments', { ...tour, isDirty: 0 }).catch(() => { });
                        }
                    }
                }
            }
            const publicTours = publicDb ? await publicDb.getAll('tournaments') : [];
            const byId = new Map();
            for (const tour of publicTours || []) {
                if (tour?.id) byId.set(tour.id, tour);
            }
            for (const tour of localTours || []) {
                if (!tour?.id) continue;
                const existing = byId.get(tour.id);
                if (!existing || shouldKeepLocalRecord(tour, existing) || toTimestampMs(tour.updatedAt ?? tour.createdAt) >= toTimestampMs(existing.updatedAt ?? existing.createdAt)) {
                    byId.set(tour.id, tour);
                }
            }
            return [...byId.values()];
        } catch (err) {
            console.error("DB GetPublicAll Tournaments Error:", err);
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
    async getPublicById(id) {
        try {
            const db = await initDB();
            const publicDb = await openPublicTournamentsDB();
            const local = await db.get('tournaments', id);
            const cached = publicDb ? await publicDb.get('tournaments', id) : null;
            if (!local) return cached || null;
            if (!cached) return local;
            if (shouldKeepLocalRecord(local, cached) || toTimestampMs(local.updatedAt ?? local.createdAt) >= toTimestampMs(cached.updatedAt ?? cached.createdAt)) {
                return local;
            }
            return cached;
        } catch (err) {
            console.error("DB GetPublic Tournament Error:", err);
            throw err;
        }
    },
    async cachePublic(cloudTournaments = []) {
        if (!Array.isArray(cloudTournaments)) return;
        const db = await initDB();
        const publicDb = await openPublicTournamentsDB();
        const uid = auth.currentUser?.uid || null;
        const localTours = await db.getAll('tournaments');
        const localById = new Map((localTours || []).map(item => [item.id, item]));
        const cloudIds = new Set(cloudTournaments.map(item => item?.id).filter(Boolean));

        for (const tour of cloudTournaments) {
            if (!tour?.id) continue;
            if (publicDb) {
                await publicDb.put('tournaments', { ...tour, isDirty: 0 }).catch(() => { });
            }
            if (uid && tour.ownerUid === uid) {
                const local = localById.get(tour.id);
                if (!shouldKeepLocalRecord(local, tour)) {
                    await db.put('tournaments', { ...tour, isDirty: 0 }).catch(() => { });
                }
            }
        }

        if (publicDb) {
            const cachedTours = await publicDb.getAll('tournaments');
            for (const cached of cachedTours || []) {
                if (!cached?.id || cloudIds.has(cached.id)) continue;
                const local = localById.get(cached.id);
                const isLocalDirty = local && (local.isDirty === 1 || local.isDirty === true);
                if (!isLocalDirty) {
                    await publicDb.delete('tournaments', cached.id).catch(() => { });
                }
            }
        }

        if (uid) {
            for (const local of localTours || []) {
                if (!local?.id || local.ownerUid !== uid || cloudIds.has(local.id)) continue;
                const isLocalDirty = local.isDirty === 1 || local.isDirty === true;
                if (!isLocalDirty) {
                    await db.delete('tournaments', local.id).catch(() => { });
                }
            }
        }
    },
    async save(tournament, skipSync = false) {
        try {
            ensureOwnerUid(tournament);
            if (!skipSync) {
                tournament.updatedAt = Date.now();
            }
            tournament.isPublic = tournament.isPublic !== false;
            tournament.isDirty = !skipSync ? 1 : 0;
            const db = await initDB();
            const writeEpoch = scopeEpoch;
            const snapshot = { ...tournament };
            const result = await db.put('tournaments', tournament);

            if (tournament.ownerUid && tournament.isPublic !== false) {
                const publicDb = await openPublicTournamentsDB();
                if (publicDb) {
                    await publicDb.put('tournaments', { ...tournament, isDirty: 0 }).catch(() => { });
                }
            }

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
            const publicDb = await openPublicTournamentsDB();
            const localExisting = await db.get('tournaments', id);
            const publicExisting = publicDb ? await publicDb.get('tournaments', id) : null;
            const existing = localExisting || publicExisting;
            const uid = auth.currentUser?.uid || null;

            if (uid && existing?.ownerUid && existing.ownerUid !== uid) {
                throw new Error("Only the tournament organizer can delete this tournament.");
            }
            if (!uid && existing?.ownerUid) {
                throw new Error("Sign in as the tournament organizer to delete it.");
            }

            await db.delete('tournaments', id);
            if (publicDb) {
                await publicDb.delete('tournaments', id).catch(() => { });
            }
            if (uid && (!existing?.ownerUid || existing.ownerUid === uid)) {
                await deleteTournamentFromCloud(id).catch((err) => {
                    console.warn("[DB] Cloud tournament delete skipped:", err?.message || err);
                });
            }
            return true;
        } catch (err) {
            console.error("DB Delete Tournament Error:", err);
            throw err;
        }
    }
};

export const matchHistoryDB = {
    async get(matchId) {
        if (!matchId) return [];
        try {
            const db = await initDB();
            if (!db.objectStoreNames.contains('history')) return [];
            const record = await db.get('history', matchId);
            return Array.isArray(record?.snapshots) ? record.snapshots : [];
        } catch (err) {
            console.error("DB Get Match History Error:", err);
            return [];
        }
    },
    async save(matchId, snapshots = []) {
        if (!matchId) return;
        try {
            const db = await initDB();
            if (!db.objectStoreNames.contains('history')) return;
            const trimmed = Array.isArray(snapshots) ? snapshots.slice(-50) : [];
            if (trimmed.length === 0) {
                await db.delete('history', matchId).catch(() => { });
                return;
            }
            await db.put('history', {
                id: matchId,
                snapshots: trimmed,
                updatedAt: Date.now()
            });
        } catch (err) {
            console.error("DB Save Match History Error:", err);
        }
    },
    async delete(matchId) {
        if (!matchId) return;
        try {
            const db = await initDB();
            if (!db.objectStoreNames.contains('history')) return;
            await db.delete('history', matchId);
        } catch (err) {
            console.error("DB Delete Match History Error:", err);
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

const PUBLIC_GROUNDS_DB_NAME = 'StreetScorerPublicGrounds';

const openPublicGroundsDB = async () => {
    try {
        return await openDB(PUBLIC_GROUNDS_DB_NAME, 1, {
            upgrade(db) {
                if (!db.objectStoreNames.contains('grounds')) {
                    db.createObjectStore('grounds', { keyPath: 'id' });
                }
            }
        });
    } catch (err) {
        console.warn("[DB] Public grounds cache unavailable:", err?.message || err);
        return null;
    }
};

export const groundsDB = {
    async getAll() {
        const db = await initDB();
        const localGrounds = await db.getAll('grounds');
        const uid = auth.currentUser?.uid || null;
        const publicDb = await openPublicGroundsDB();

        for (let i = 0; i < localGrounds.length; i += 1) {
            const ground = localGrounds[i];
            if (!ground?.id) continue;
            if (uid && !ground.ownerUid) {
                const stamped = { ...ground, ownerUid: uid, isPublic: true, isDirty: 1 };
                localGrounds[i] = stamped;
                await db.put('grounds', stamped);
                if (publicDb) {
                    await publicDb.put('grounds', { ...stamped, isDirty: 0 }).catch(() => { });
                }
                const writeEpoch = scopeEpoch;
                syncGround(stamped).then((synced) => {
                    if (synced === true && writeEpoch === scopeEpoch) {
                        clearDirtyFlag('grounds', stamped.id, stamped, writeEpoch, db).catch(() => { });
                    }
                }).catch(() => { });
            } else if (ground.ownerUid && publicDb) {
                const cached = await publicDb.get('grounds', ground.id);
                if (!cached || toTimestampMs(ground.updatedAt ?? ground.createdAt) >= toTimestampMs(cached.updatedAt ?? cached.createdAt)) {
                    await publicDb.put('grounds', { ...ground, isDirty: 0 }).catch(() => { });
                }
            }
        }

        const publicGrounds = publicDb ? await publicDb.getAll('grounds') : [];
        const byId = new Map();
        for (const ground of publicGrounds || []) {
            if (ground?.id) byId.set(ground.id, ground);
        }
        for (const ground of localGrounds || []) {
            if (!ground?.id) continue;
            const existing = byId.get(ground.id);
            if (!existing || shouldKeepLocalRecord(ground, existing) || toTimestampMs(ground.updatedAt ?? ground.createdAt) >= toTimestampMs(existing.updatedAt ?? existing.createdAt)) {
                byId.set(ground.id, ground);
            }
        }
        return [...byId.values()];
    },
    async save(ground, skipSync = false) {
        const db = await initDB();
        ensureOwnerUid(ground);
        ground.isPublic = true;
        ground.isDirty = !skipSync ? 1 : 0;
        const writeEpoch = scopeEpoch;
        const snapshot = { ...ground };
        const result = await db.put('grounds', ground);

        if (ground.ownerUid) {
            const publicDb = await openPublicGroundsDB();
            if (publicDb) {
                await publicDb.put('grounds', { ...ground, isDirty: 0 }).catch(() => { });
            }
        }

        if (!skipSync) {
            syncGround(ground).then((synced) => {
                if (synced === true && writeEpoch === scopeEpoch) {
                    clearDirtyFlag('grounds', ground.id, snapshot, writeEpoch, db).catch(() => { });
                }
            }).catch(() => { });
        }

        return result;
    },
    async cachePublic(cloudGrounds = []) {
        if (!Array.isArray(cloudGrounds)) return;
        const db = await initDB();
        const publicDb = await openPublicGroundsDB();
        const uid = auth.currentUser?.uid || null;
        const localGrounds = await db.getAll('grounds');
        const localById = new Map((localGrounds || []).map(item => [item.id, item]));
        const cloudIds = new Set(cloudGrounds.map(item => item?.id).filter(Boolean));

        for (const ground of cloudGrounds) {
            if (!ground?.id) continue;
            if (publicDb) {
                await publicDb.put('grounds', { ...ground, isDirty: 0 }).catch(() => { });
            }
            if (uid && ground.ownerUid === uid) {
                const local = localById.get(ground.id);
                if (!shouldKeepLocalRecord(local, ground)) {
                    await db.put('grounds', { ...ground, isDirty: 0 }).catch(() => { });
                }
            }
        }

        if (publicDb) {
            const cachedGrounds = await publicDb.getAll('grounds');
            for (const cached of cachedGrounds || []) {
                if (!cached?.id || cloudIds.has(cached.id)) continue;
                const local = localById.get(cached.id);
                const isLocalDirty = local && (local.isDirty === 1 || local.isDirty === true);
                if (!isLocalDirty) {
                    await publicDb.delete('grounds', cached.id).catch(() => { });
                }
            }
        }

        if (uid) {
            for (const local of localGrounds || []) {
                if (!local?.id || local.ownerUid !== uid || cloudIds.has(local.id)) continue;
                const isLocalDirty = local.isDirty === 1 || local.isDirty === true;
                if (!isLocalDirty) {
                    await db.delete('grounds', local.id).catch(() => { });
                }
            }
        }
    },
    async delete(id) {
        const db = await initDB();
        const publicDb = await openPublicGroundsDB();
        const localExisting = await db.get('grounds', id);
        const publicExisting = publicDb ? await publicDb.get('grounds', id) : null;
        const existing = localExisting || publicExisting;
        const uid = auth.currentUser?.uid || null;

        if (uid && existing?.ownerUid && existing.ownerUid !== uid) {
            throw new Error("Only the user who registered this ground can delete it.");
        }
        if (!uid && existing?.ownerUid) {
            throw new Error("Sign in as the user who registered this ground to delete it.");
        }

        await db.delete('grounds', id);
        if (publicDb) {
            await publicDb.delete('grounds', id).catch(() => { });
        }
        if (uid && (!existing?.ownerUid || existing.ownerUid === uid)) {
            await deleteGroundFromCloud(id).catch((err) => {
                console.warn("[DB] Cloud ground delete skipped:", err?.message || err);
            });
        }
        return true;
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
        const { players = [], teams = [], matches = [], tournaments = [], grounds = [] } = results;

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
        for (const ground of grounds) {
            if (mergeEpoch !== scopeEpoch) return false;
            const local = await db.get('grounds', ground.id);
            if (shouldKeepLocalRecord(local, ground)) continue;
            ground.isDirty = ground.isDirty !== undefined ? ground.isDirty : 0;
            await groundsDB.save(ground, true);
        }

        if (mergeEpoch !== scopeEpoch) return false;
        console.log("[DB] Merge complete:", {
            players: players.length,
            teams: teams.length,
            matches: matches.length,
            tournaments: tournaments.length,
            grounds: grounds.length
        });
        return true;
    } catch (err) {
        console.error("DB Merge Error:", err);
        throw err;
    }
};
