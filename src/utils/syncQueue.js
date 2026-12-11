import { initDB, getScopeEpoch, getActiveScope } from './db';
import { syncPlayer, syncTeam, syncMatch, syncTournament, syncGround, deleteMatchFromCloud, getPendingMatchDeletes, removePendingMatchDelete } from './syncService';
import { auth } from '../firebase';

let activeRun = null; // { id: number, epoch: number } | null
let nextRunId = 0;

/**
 * Scans all stores for 'isDirty' items and attempts to sync them.
 */
export const processSyncQueue = async () => {
    if (!navigator.onLine) return;

    const runUid = auth.currentUser?.uid;
    if (!runUid) {
        console.log("[SyncQueue] Skip: No authenticated user.");
        return;
    }

    const runEpoch = getScopeEpoch();
    if (getActiveScope() !== runUid) {
        console.log("[SyncQueue] Skip: Active DB scope does not match authenticated user.");
        return;
    }

    if (activeRun && activeRun.epoch === runEpoch) {
        return;
    }

    const myRunId = ++nextRunId;
    activeRun = { id: myRunId, epoch: runEpoch };
    const isCurrentRunValid = () =>
        getScopeEpoch() === runEpoch && auth.currentUser?.uid === runUid;

    console.log("[SyncQueue] Starting background sync scan...");

    try {
        const db = await initDB();
        if (!isCurrentRunValid()) {
            console.log("[SyncQueue] Scope changed during DB init; stopping queue run.");
            return;
        }

        const stores = [
            { name: 'players', sync: syncPlayer },
            { name: 'teams', sync: syncTeam },
            { name: 'matches', sync: syncMatch },
            { name: 'tournaments', sync: syncTournament },
            { name: 'grounds', sync: syncGround }
        ];

        for (const store of stores) {
            if (!isCurrentRunValid()) {
                console.log("[SyncQueue] Auth or scope changed; stopping queue run.");
                return;
            }

            try {
                const tx = db.transaction(store.name, 'readonly');
                const idbStore = tx.objectStore(store.name);

                // Fetch all and filter in memory for absolute stability
                const allItems = await idbStore.getAll();
                const dirtyItems = allItems.filter(item => item && (item.isDirty === 1 || item.isDirty === true));

                if (dirtyItems.length > 0) {
                    console.log(`[SyncQueue] Found ${dirtyItems.length} dirty items in ${store.name}`);
                    for (const item of dirtyItems) {
                        if (!isCurrentRunValid()) {
                            console.log("[SyncQueue] Auth or scope changed; stopping queue run.");
                            return;
                        }

                        try {
                            const synced = await store.sync(item);
                            if (!isCurrentRunValid()) {
                                console.log("[SyncQueue] Auth or scope changed during sync; skipping dirty-flag clear.");
                                return;
                            }
                            if (synced === true) {
                                const latest = await db.get(store.name, item.id);
                                if (!isCurrentRunValid()) return;
                                if (latest) {
                                    const extraFields = store.name === 'matches' ? { cloudSynced: true } : {};
                                    if (latest.isDirty === 1 || latest.isDirty === true) {
                                        // Preserve dirty state if record changed locally while sync was in flight
                                        const changedLocally = JSON.stringify({ ...latest, isDirty: 0, ...extraFields }) !== JSON.stringify({ ...item, isDirty: 0, ...extraFields });
                                        if (!changedLocally) {
                                            await db.put(store.name, { ...latest, isDirty: 0, ...extraFields });
                                        } else if (store.name === 'matches' && latest.cloudSynced !== true) {
                                            await db.put(store.name, { ...latest, cloudSynced: true });
                                        }
                                    } else if (store.name === 'matches' && latest.cloudSynced !== true) {
                                        await db.put(store.name, { ...latest, cloudSynced: true });
                                    }
                                }
                            }
                        } catch (e) {
                            console.warn(`[SyncQueue] Failed to sync item ${item.id} in ${store.name}:`, e.message);
                        }
                    }
                }
            } catch (storeError) {
                // Catch errors specific to this store (e.g. index access failure)
                // so that other stores can still be processed.
                console.error(`[SyncQueue] Store "${store.name}" processing failed:`, storeError);
            }
        }

        const pendingMatchDeletes = getPendingMatchDeletes(runUid);
        for (const matchId of pendingMatchDeletes) {
            if (!isCurrentRunValid()) {
                console.log("[SyncQueue] Auth or scope changed; stopping pending match deletes.");
                return;
            }
            try {
                const deleted = await deleteMatchFromCloud(matchId);
                if (deleted) {
                    removePendingMatchDelete(runUid, matchId);
                }
            } catch (deleteErr) {
                const code = deleteErr?.code || '';
                if (code === 'not-found') {
                    removePendingMatchDelete(runUid, matchId);
                } else if (code === 'permission-denied') {
                    console.warn(`[SyncQueue] Permission denied deleting match ${matchId}; keeping queued:`, deleteErr.message);
                } else {
                    console.warn(`[SyncQueue] Failed to delete match ${matchId} from cloud:`, deleteErr.message);
                }
            }
        }
    } catch (err) {
        console.error("[SyncQueue] Database access failed:", err);
    } finally {
        if (activeRun?.id === myRunId) {
            activeRun = null;
        }
        console.log("[SyncQueue] Scan finished.");
    }
};

let isInitialized = false;
let onlineHandler = null;
let syncIntervalId = null;

/**
 * Setup listeners for online/offline events to trigger sync.
 */
export const initSyncQueue = () => {
    const cleanup = () => {
        if (!isInitialized) return;
        if (onlineHandler) {
            window.removeEventListener('online', onlineHandler);
            onlineHandler = null;
        }
        if (syncIntervalId !== null) {
            clearInterval(syncIntervalId);
            syncIntervalId = null;
        }
        isInitialized = false;
    };

    if (isInitialized) {
        return cleanup;
    }

    isInitialized = true;

    // Initial run
    processSyncQueue();

    // Listen for network changes
    onlineHandler = () => {
        console.log("[SyncQueue] Network online. Triggering sync...");
        processSyncQueue();
    };
    window.addEventListener('online', onlineHandler);

    // Run periodically as fallback (every 5 minutes)
    syncIntervalId = setInterval(processSyncQueue, 5 * 60 * 1000);

    return cleanup;
};
