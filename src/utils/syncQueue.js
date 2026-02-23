import { initDB, playersDB, teamsDB, matchesDB, tournamentsDB } from './db';
import { syncPlayer, syncTeam, syncMatch, syncTournament } from './syncService';

let isProcessing = false;

/**
 * Scans all stores for 'isDirty' items and attempts to sync them.
 */
export const processSyncQueue = async () => {
    if (isProcessing) return;
    if (!navigator.onLine) return;

    console.log("[SyncQueue] Starting background sync scan...");
    isProcessing = true;

    try {
        const db = await initDB();
        const stores = [
            { name: 'players', db: playersDB, sync: syncPlayer },
            { name: 'teams', db: teamsDB, sync: syncTeam }, // Note: teamsDB has 'update' instead of 'save'
            { name: 'matches', db: matchesDB, sync: syncMatch },
            { name: 'tournaments', db: tournamentsDB, sync: syncTournament }
        ];

        for (const store of stores) {
            const tx = db.transaction(store.name, 'readonly');
            const index = tx.store.index('isDirty');
            const dirtyItems = await index.getAll(true); // true = 1 in many index implementations, but boolean works for IDB

            // If the above doesn't work for boolean index, we can use a range or filter
            // Actually, in IDB, true is a valid key.

            if (dirtyItems.length > 0) {
                console.log(`[SyncQueue] Found ${dirtyItems.length} dirty items in ${store.name}`);
                for (const item of dirtyItems) {
                    try {
                        await store.sync(item);
                        // Clear record dirty flag
                        const saveMethod = store.db.save || store.db.update;
                        await saveMethod.call(store.db, { ...item, isDirty: false }, true);
                    } catch (e) {
                        console.warn(`[SyncQueue] Failed to sync item ${item.id} in ${store.name}:`, e.message);
                    }
                }
            }
        }
    } catch (err) {
        console.error("[SyncQueue] Fatal Error:", err);
    } finally {
        isProcessing = false;
        console.log("[SyncQueue] Scan finished.");
    }
};

/**
 * Setup listeners for online/offline events to trigger sync.
 */
export const initSyncQueue = () => {
    // Initial run
    processSyncQueue();

    // Listen for network changes
    window.addEventListener('online', () => {
        console.log("[SyncQueue] Network online. Triggering sync...");
        processSyncQueue();
    });

    // Run periodically as fallback (every 5 minutes)
    setInterval(processSyncQueue, 5 * 60 * 1000);
};
