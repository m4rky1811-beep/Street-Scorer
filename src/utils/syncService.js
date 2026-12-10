import { doc, setDoc, getDoc, updateDoc, deleteDoc, arrayUnion, collection, query, where, getDocs, limit, startAfter, serverTimestamp } from "firebase/firestore";
import { db, auth } from "../firebase";

const PUBLIC_QUERY_LIMIT = 250;

const fetchPublicCollectionPaginated = async (collectionName, pageSize = PUBLIC_QUERY_LIMIT) => {
    const results = [];
    let lastDoc = null;

    while (true) {
        const constraints = [where("isPublic", "==", true), limit(pageSize)];
        if (lastDoc) {
            constraints.push(startAfter(lastDoc));
        }
        const q = query(collection(db, collectionName), ...constraints);
        const snap = await getDocs(q);
        snap.docs.forEach((d) => {
            results.push({ id: d.id, ...d.data() });
        });
        if (snap.docs.length < pageSize) {
            break;
        }
        lastDoc = snap.docs[snap.docs.length - 1];
    }

    return results;
};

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

export const getPlayerRefId = (ref) => (
    typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id || null
);

export const dedupeTeamPlayers = (players = []) => {
    const seen = new Set();
    const result = [];
    for (const ref of players || []) {
        const id = getPlayerRefId(ref);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        result.push(typeof ref === 'string' ? { id, role: 'player' } : { ...ref, id, role: ref.role || 'player' });
    }
    return result;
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
        tournaments: [],
        grounds: []
    };

    try {
        for (const colName of collections) {
            const q = query(collection(db, colName), where("ownerUid", "==", user.uid));
            const querySnapshot = await getDocs(q);
            const seenIds = new Set();
            querySnapshot.forEach((d) => {
                seenIds.add(d.id);
                results[colName].push({ id: d.id, ...d.data() });
            });

            // Also pull teams where this user is a joined member
            if (colName === "teams") {
                try {
                    const memberQ = query(collection(db, "teams"), where("memberUids", "array-contains", user.uid));
                    const memberSnap = await getDocs(memberQ);
                    memberSnap.forEach((d) => {
                        if (!seenIds.has(d.id)) {
                            seenIds.add(d.id);
                            results.teams.push({ id: d.id, ...d.data() });
                        }
                    });
                } catch (memberErr) {
                    console.warn("[Sync] Member teams pull skipped:", memberErr.message);
                }
            }
        }
        try {
            const groundsQ = query(collection(db, "grounds"), where("ownerUid", "==", user.uid));
            const groundsSnap = await getDocs(groundsQ);
            results.grounds = groundsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch (groundsErr) {
            console.warn("[Sync] Grounds pull skipped:", groundsErr.message);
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
        const dedupedPlayers = dedupeTeamPlayers(team.players || []);
        const memberPlayerIds = dedupedPlayers.map(p => p.id);
        const existingUids = Array.isArray(team.memberUids) ? team.memberUids : [];
        const memberUids = Array.from(new Set([team.ownerUid, ...existingUids].filter(Boolean)));
        await setDoc(doc(db, "teams", team.id), {
            ...team,
            players: dedupedPlayers,
            memberPlayerIds,
            memberUids
        }, { merge: true });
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
 * Fetch a single match by ID from Firestore (used for shared public match links).
 */
export const fetchMatchById = async (matchId) => {
    if (!matchId) return null;
    try {
        const matchDoc = await getDoc(doc(db, "matches", matchId));
        if (matchDoc.exists()) {
            return { id: matchDoc.id, ...matchDoc.data() };
        }
        return null;
    } catch (error) {
        console.error("[Sync] Fetch match failed:", error.message);
        return null;
    }
};

/**
 * Delete a team owned by the current user from Firestore (and deactivate/delete its invite if present).
 */
export const deleteTeamFromCloud = async (teamId, inviteToken = null) => {
    if (!teamId || !auth.currentUser) return false;
    await deleteDoc(doc(db, "teams", teamId));
    if (inviteToken) {
        await deleteDoc(doc(db, "teamInvites", inviteToken)).catch(() => { });
    }
    return true;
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
 * Generate and save a secure invite token for a team, and publish a minimal
 * `teamInvites/{token}` preview document (never exposing the team roster).
 */
export const generateInviteToken = async (teamOrId) => {
    const teamId = typeof teamOrId === 'string' ? teamOrId : teamOrId?.id;
    if (!teamId || !auth.currentUser) return null;

    const token = crypto.randomUUID();
    try {
        const team = typeof teamOrId === 'object' && teamOrId?.name
            ? teamOrId
            : await fetchTeamById(teamId);
        if (!team) throw new Error("Team must be synced to cloud before creating an invite link.");

        // Ensure team exists in Firestore with ownerUid and record active inviteToken
        const ownerUid = team.ownerUid || auth.currentUser.uid;
        await setDoc(doc(db, "teams", teamId), {
            ...team,
            id: teamId,
            ownerUid,
            inviteToken: token,
            updatedAt: Date.now()
        }, { merge: true });

        await setDoc(doc(db, "teamInvites", token), {
            teamId,
            teamName: team.name || 'Team',
            teamLogoUrl: team.logoUrl || '',
            ownerUid,
            active: true,
            createdAt: serverTimestamp()
        });

        return token;
    } catch (error) {
        console.error("[Sync] Token generation failed:", error.message);
        throw error;
    }
};

/**
 * Fetch minimal invitation preview data by token (never reads `teams/{teamId}` roster).
 */
export const fetchTeamInvite = async (token) => {
    if (!token) return null;
    try {
        const inviteSnap = await getDoc(doc(db, "teamInvites", token));
        if (!inviteSnap.exists()) return null;
        const data = inviteSnap.data();
        if (data?.active !== true) return null;
        return { token: inviteSnap.id, ...data };
    } catch (error) {
        console.error("[Sync] Fetch team invite failed:", error.message);
        if (error?.code === 'permission-denied') {
            throw new Error("Unable to verify this invitation link. Please ask the team owner to generate a new invite link.");
        }
        throw error;
    }
};

/**
 * Directly add the authenticated user's verified player to `teams/{teamId}`
 * using a valid active invitation token (never overwrites existing members or ownerUid).
 */
export const joinTeamWithInvite = async ({ teamId, token, playerId }) => {
    const uid = auth.currentUser?.uid;
    if (!teamId || !token || !playerId || !uid) {
        throw new Error("Sign in with a valid player profile to join this team.");
    }

    const invite = await fetchTeamInvite(token);
    if (!invite || invite.active !== true || invite.teamId !== teamId) {
        throw new Error("This invite link is invalid, expired, or has been deactivated.");
    }

    await updateDoc(doc(db, "teams", teamId), {
        players: arrayUnion({ id: playerId, role: 'player' }),
        memberUids: arrayUnion(uid),
        memberPlayerIds: arrayUnion(playerId),
        inviteToken: token,
        updatedAt: Date.now()
    });

    return { status: 'joined', invite };
};

/**
 * Fetch safe public-only player profiles from `publicPlayers/{playerId}`.
 * Never exposes private PII (email, phone, DOB, userUid).
 */
export const fetchPublicPlayersByIds = async (playerIds = []) => {
    if (!auth.currentUser || !Array.isArray(playerIds) || playerIds.length === 0) return {};
    const uniqueIds = Array.from(new Set(playerIds.filter(Boolean)));
    const entries = await Promise.all(uniqueIds.map(async (playerId) => {
        try {
            const snap = await getDoc(doc(db, "publicPlayers", playerId));
            if (!snap.exists()) return null;
            const data = snap.data();
            if (!data?.searchable) return null;
            const resolvedId = data.playerId || playerId;
            return [resolvedId, {
                id: resolvedId,
                name: data.displayName || data.username || 'Player',
                displayName: data.displayName || null,
                username: data.username || null,
                profilePhotoUrl: data.profilePhotoUrl || null,
                isPublicProfile: true
            }];
        } catch {
            return null;
        }
    }));
    return Object.fromEntries(entries.filter(Boolean));
};

/**
 * Mirror a registered ground to Firestore so other users can view it.
 */
export const syncGround = async (ground) => {
    if (!canSync(ground, "ground")) return false;
    try {
        await setDoc(doc(db, "grounds", ground.id), {
            ...ground,
            isPublic: true
        }, { merge: true });
        console.log(`[Sync] Ground mirrored: ${ground.id}`);
        return true;
    } catch (error) {
        console.warn(`[Sync] Ground failed:`, error.message);
        throw error;
    }
};

/**
 * Delete a ground owned by the current user from Firestore.
 */
export const deleteGroundFromCloud = async (groundId) => {
    if (!groundId || !auth.currentUser) return false;
    await deleteDoc(doc(db, "grounds", groundId));
    return true;
};

/**
 * Fetch all public registered grounds from Firestore.
 */
export const fetchPublicGrounds = async () => {
    try {
        const groundsQuery = auth.currentUser
            ? collection(db, "grounds")
            : query(collection(db, "grounds"), where("isPublic", "==", true));
        const snap = await getDocs(groundsQuery);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (error) {
        console.warn("[Sync] Fetch public grounds skipped:", error.message);
        return null;
    }
};

/**
 * Fetch all public tournaments from Firestore so other users can view them.
 */
export const fetchPublicTournaments = async () => {
    try {
        return await fetchPublicCollectionPaginated("tournaments");
    } catch (error) {
        console.warn("[Sync] Fetch public tournaments skipped:", error.message);
        return null;
    }
};

/**
 * Fetch a single public (or owned) tournament by ID from Firestore.
 */
export const fetchTournamentById = async (tournamentId) => {
    if (!tournamentId) return null;
    try {
        const tourDoc = await getDoc(doc(db, "tournaments", tournamentId));
        if (tourDoc.exists()) {
            return { id: tourDoc.id, ...tourDoc.data() };
        }
        return null;
    } catch (error) {
        console.warn("[Sync] Fetch tournament skipped:", error.message);
        return null;
    }
};

/**
 * Fetch all public matches from Firestore (for tournament fixtures, standings & leaderboards).
 */
export const fetchPublicMatches = async () => {
    try {
        return await fetchPublicCollectionPaginated("matches");
    } catch (error) {
        console.warn("[Sync] Fetch public matches skipped:", error.message);
        return null;
    }
};

/**
 * Delete a tournament owned by the current user from Firestore.
 */
export const deleteTournamentFromCloud = async (tournamentId) => {
    if (!tournamentId || !auth.currentUser) return false;
    await deleteDoc(doc(db, "tournaments", tournamentId));
    return true;
};

/**
 * Delete a match owned by the current user from Firestore.
 */
export const deleteMatchFromCloud = async (matchId) => {
    if (!matchId || !auth.currentUser) return false;
    await deleteDoc(doc(db, "matches", matchId));
    return true;
};
