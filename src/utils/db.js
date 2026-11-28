import { openDB } from 'idb';
import { syncTournament, syncMatch, syncPlayer, syncTeam } from './syncService';
import { auth } from '../firebase';

const ensureOwnerUid = (data) => {
    if (data && !data.ownerUid && auth.currentUser) {
        data.ownerUid = auth.currentUser.uid;
    }
    return data;
};

const DB_NAME = 'StreetScorerDB';
const DB_VERSION = 7;

let dbPromise;

export const checkDatabaseReady = async () => {
    try {
        await initDB();
        return true;
    } catch (e) {
        console.error("DB check error:", e);
        return false;
    }
};

export const initDB = async () => {
    if (dbPromise) {
        try {
            const db = await dbPromise;
            return db;
        } catch (e) {
            console.error("DB init error:", e);
            dbPromise = null;
        }
    }

    dbPromise = openDB(DB_NAME, DB_VERSION, {
        upgrade(db, oldVersion, newVersion, tx) {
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
        },
        blocked() {
            console.warn('Database upgrade blocked by another connection');
        },
        blocking() {
            console.warn('Database connection is blocking an upgrade in another tab');
        },
        terminated() {
            console.error('Database connection terminated unexpectedly');
            dbPromise = null;
        },
    });

    try {
        const db = await dbPromise;
        // One-time fix for boolean isDirty keys (which are invalid for index queries)
        setTimeout(() => fixOldDirtyKeys(db), 1000);
        return db;
    } catch (err) {
        console.error("Failed to initialize database:", err);
        dbPromise = null;
        throw new Error("DATABASE_NOT_READY");
    }
};

const fixOldDirtyKeys = async (db) => {
    const stores = ['teams', 'matches', 'tournaments', 'players'];
    console.log("[DB] Checking for legacy boolean isDirty keys...");
    for (const storeName of stores) {
        if (!db.objectStoreNames.contains(storeName)) continue;
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const all = await store.getAll();
        for (const item of all) {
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
            const result = await db.add('teams', team);
            if (!skipSync) syncTeam(team).then(() => {
                teamsDB.update({ ...team, isDirty: 0 }, true).catch(() => { });
            }).catch(() => { });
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
            team.isDirty = !skipSync ? 1 : 0;
            const result = await db.put('teams', team);
            if (!skipSync) {
                syncTeam(team).then(() => {
                    // Success! Clear dirty flag
                    teamsDB.update({ ...team, isDirty: 0 }, true).catch(() => { });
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
            const result = await db.put('players', player);
            if (!skipSync) {
                syncPlayer(player).then(() => {
                    playersDB.save({ ...player, isDirty: 0 }, true).catch(() => { });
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
            const result = await db.put('matches', match);

            // Mirroring: Sync to cloud
            if (!skipSync) {
                syncMatch(match).then(() => {
                    matchesDB.save({ ...match, isDirty: 0 }, true).catch(() => { });
                }).catch(() => { });
            }

            // Career Stats: Recompute player profiles whenever a completed match is saved
            if (match.status === 'COMPLETED') {
                import('./playerStats').then(m => {
                    const playerIds = m.getMatchPlayerIds(match);
                    m.recomputePlayersCareerStats(playerIds);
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
                import('./playerStats').then(m => {
                    const playerIds = m.getMatchPlayerIds(match);
                    m.recomputePlayersCareerStats(playerIds);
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
            const result = await db.put('tournaments', tournament);

            // Mirroring: Sync tournament metadata, fixtures, and standings
            if (!skipSync) {
                syncTournament(tournament).then(() => {
                    tournamentsDB.save({ ...tournament, isDirty: 0 }, true).catch(() => { });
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

export const mergeUserData = async (results) => {
    if (!results) return;
    try {
        const { players = [], teams = [], matches = [], tournaments = [] } = results;

        // Save everything to local IndexedDB, skipping sync-out to avoid loops
        for (const p of players) {
            p.isDirty = p.isDirty !== undefined ? p.isDirty : 0;
            await playersDB.save(p, true);
        }
        for (const t of teams) {
            t.isDirty = t.isDirty !== undefined ? t.isDirty : 0;
            await teamsDB.update(t, true);
        }
        for (const m of matches) {
            m.isDirty = m.isDirty !== undefined ? m.isDirty : 0;
            await matchesDB.save(m, true);
        }
        for (const tour of tournaments) {
            tour.isDirty = tour.isDirty !== undefined ? tour.isDirty : 0;
            await tournamentsDB.save(tour, true);
        }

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
