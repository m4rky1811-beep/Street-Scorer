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
 * @returns {Promise<boolean>} true if written to Firestore, false if skipped
 */
export const syncTournament = async (tournament) => {
    if (!canSync(tournament, "tournament")) return false;
    try {
        await setDoc(doc(db, "tournaments", tournament.id), tournament, { merge: true });
        console.log(`[Sync] Tournament mirrored: ${tournament.id}`);
        return true;
    } catch (error) {
        console.warn(`[Sync] Tournament failed:`, error.message);
        throw error;
    }
};

/**
 * Mirror a match to Firestore.
 * @returns {Promise<boolean>} true if written to Firestore, false if skipped
 */
export const syncMatch = async (match) => {
    if (!canSync(match, "match")) return false;
    try {
        await setDoc(doc(db, "matches", match.id), match, { merge: true });
        console.log(`[Sync] Match mirrored: ${match.id}`);
        return true;
    } catch (error) {
        console.warn(`[Sync] Match failed:`, error.message);
        throw error;
    }
};

/**
 * Mirror a player to Firestore.
 * @returns {Promise<boolean>} true if written to Firestore, false if skipped
 */
export const syncPlayer = async (player) => {
    if (!canSync(player, "player")) return false;
    try {
        await setDoc(doc(db, "players", player.id), player, { merge: true });
        return true;
    } catch (error) {
        console.warn(`[Sync] Player failed:`, error.message);
        throw error;
    }
};

/**
 * Mirror a team to Firestore.
 * @returns {Promise<boolean>} true if written to Firestore, false if skipped
 */
export const syncTeam = async (team) => {
    if (!canSync(team, "team")) return false;
    try {
        await setDoc(doc(db, "teams", team.id), team, { merge: true });
        return true;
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

/**
 * Fetch a player linked to a specific Firebase UID from Firestore.
 */
export const fetchPlayerByUserUid = async (userUid) => {
    if (!userUid) return null;
    try {
        const q = query(collection(db, "players"), where("userUid", "==", userUid));
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
            const firstDoc = querySnapshot.docs[0];
            return { id: firstDoc.id, ...firstDoc.data() };
        }
        return null;
    } catch (error) {
        console.error("[Sync] Fetch player by userUid failed:", error.message);
        return null;
    }
};

/**
 * Fetch a single team by ID from Firestore.
 */
export const fetchTeamById = async (teamId) => {
    if (!teamId) return null;
    try {
        const teamDoc = await getDoc(doc(db, "teams", teamId));
        if (teamDoc.exists()) {
            return { id: teamDoc.id, ...teamDoc.data() };
        }
        return null;
    } catch (error) {
        console.error("[Sync] Fetch team failed:", error.message);
        throw error;
    }
};

/**
 * Generate and save a secure invite token for a team.
 */
export const generateInviteToken = async (teamId) => {
    if (!teamId || !auth.currentUser) return null;
    const token = crypto.randomUUID();
    try {
        await setDoc(doc(db, "teams", teamId), {
            inviteToken: token,
            updatedAt: Date.now()
        }, { merge: true });
        return token;
    } catch (error) {
        console.error("[Sync] Token generation failed:", error.message);
        throw error;
    }
};

/**
 * Join a team using an invite token.
 * This appends the playerId to the players array in Firestore.
 */
export const joinTeamWithToken = async (teamId, token, playerId) => {
    if (!teamId || !token || !playerId || !auth.currentUser) throw new Error("Missing join data");

    try {
        // Fetch current team to verify token and check for duplicates
        const team = await fetchTeamById(teamId);
        if (!team) throw new Error("Team not found");
        if (team.inviteToken !== token) throw new Error("Invalid or expired invite link");

        // Client-side duplicate check
        const isAlreadyMember = team.players.some(p => (typeof p === 'string' ? p : p.id) === playerId);
        if (isAlreadyMember) return { status: 'already_member', team };

        // Append player - using the standard {id, role} structure if possible, 
        // or just ID if the team uses simple string array (handling inconsistency)
        const newPlayerEntry = typeof team.players[0] === 'object' ? { id: playerId, role: 'player' } : playerId;
        const updatedPlayers = [...team.players, newPlayerEntry];

        await setDoc(doc(db, "teams", teamId), {
            players: updatedPlayers,
            inviteToken: token, // Sent back to satisfy security rule requirement
            updatedAt: Date.now()
        }, { merge: true });

        return { status: 'success', team: { ...team, players: updatedPlayers } };
    } catch (error) {
        console.error("[Sync] Join team failed:", error.message);
        throw error;
    }
};
