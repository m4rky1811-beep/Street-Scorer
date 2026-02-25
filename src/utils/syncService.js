import { doc, setDoc, getDoc, collection, query, where, getDocs } from "firebase/firestore";
import { db, auth } from "../firebase";

/**
 * Common check to ensure only owned data is synced to cloud.
 */
const canSync = (data, type = "data") => {
    if (!data?.id) {
        console.warn(`[Sync] Skip: No ID for ${type}`);
        return false;
    }
    if (!auth.currentUser) {
        console.log(`[Sync] Skip: No authenticated user for ${type} ${data.id}`);
        return false;
    }
    if (!data?.ownerUid) {
        console.warn(`[Sync] Skip: No ownerUid for ${type} ${data.id}`);
        return false;
    }
    if (data.ownerUid !== auth.currentUser.uid) {
        console.warn(`[Sync] Skip: Ownership mismatch for ${type} ${data.id}`);
        return false;
    }
    return true;
};

/**
 * Pull all data belonging to the user from Firestore.
 * This is used for new devices or manual sync.
 */
export const pullUserData = async (user) => {
    if (!user) return null;

    const collections = ["players", "teams", "matches", "tournaments"];
    const results = {
        players: [],
        teams: [],
        matches: [],
        tournaments: []
    };

    try {
        for (const colName of collections) {
            const q = query(collection(db, colName), where("ownerUid", "==", user.uid));
            const querySnapshot = await getDocs(q);
            querySnapshot.forEach((doc) => {
                results[colName].push({ id: doc.id, ...doc.data() });
            });
        }
        return results;
    } catch (error) {
        console.error("[Sync] Pull failed:", error.message);
        throw error;
    }
};

/**
 * Mirror a tournament to Firestore.
 */
export const syncTournament = async (tournament) => {
    if (!canSync(tournament, "tournament")) return;
    try {
        await setDoc(doc(db, "tournaments", tournament.id), tournament, { merge: true });
        console.log(`[Sync] Tournament mirrored: ${tournament.id}`);
    } catch (error) {
        console.warn(`[Sync] Tournament failed:`, error.message);
        throw error;
    }
};

/**
 * Mirror a match to Firestore.
 */
export const syncMatch = async (match) => {
    if (!canSync(match, "match")) return;
    try {
        await setDoc(doc(db, "matches", match.id), match, { merge: true });
        console.log(`[Sync] Match mirrored: ${match.id}`);
    } catch (error) {
        console.warn(`[Sync] Match failed:`, error.message);
        throw error;
    }
};

/**
 * Mirror a player to Firestore.
 */
export const syncPlayer = async (player) => {
    if (!canSync(player, "player")) return;
    try {
        await setDoc(doc(db, "players", player.id), player, { merge: true });
    } catch (error) {
        console.warn(`[Sync] Player failed:`, error.message);
        throw error;
    }
};

/**
 * Mirror a team to Firestore.
 */
export const syncTeam = async (team) => {
    if (!canSync(team, "team")) return;
    try {
        await setDoc(doc(db, "teams", team.id), team, { merge: true });
    } catch (error) {
        console.warn(`[Sync] Team failed:`, error.message);
        throw error;
    }
};

/**
 * Fetch a single player by ID from Firestore.
 */
export const fetchPlayerById = async (playerId) => {
    if (!playerId) return null;
    try {
        const playerDoc = await getDoc(doc(db, "players", playerId));
        if (playerDoc.exists()) {
            return { id: playerDoc.id, ...playerDoc.data() };
        }
        return null;
    } catch (error) {
        console.error("[Sync] Fetch player failed:", error.message);
        throw error;
    }
};
