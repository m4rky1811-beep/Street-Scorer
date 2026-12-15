import {
    collection,
    doc,
    getDoc,
    getDocs,
    limit,
    onSnapshot,
    query,
    runTransaction,
    setDoc,
    where
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { auctionsDB } from './db';

const AUCTIONS_COLLECTION = 'auctions';
const LOCAL_ROOM_PREFIX = 'streetscorer_auction_room_';
const LOCAL_INDEX_KEY = 'streetscorer_auction_room_index';
const CHANNEL_NAME = 'streetscorer-auction-sync';

const safeChannel = () => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
    try {
        return new BroadcastChannel(CHANNEL_NAME);
    } catch {
        return null;
    }
};

export const generateRoomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i += 1) {
        out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
};

export const normalizeRoomCode = (value) =>
    String(value || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '');

export const createInitialLiveState = (auction) => {
    const players = Array.isArray(auction?.players) ? auction.players : [];
    const idx = Math.max(0, Number(auction?.currentPlayerIndex) || 0);
    const currentPlayer = players[idx] || null;
    const basePrice = Number(currentPlayer?.basePrice ?? auction?.config?.basePrice ?? 0) || 0;
    const existing = auction?.liveState || {};

    if (
        existing &&
        existing.playerIndex === idx &&
        existing.playerId === (currentPlayer?.id || null)
    ) {
        return {
            playerIndex: idx,
            playerId: currentPlayer?.id || null,
            currentBid: Number(existing.currentBid ?? basePrice) || 0,
            highestBidderIndex:
                existing.highestBidderIndex !== undefined ? existing.highestBidderIndex : null,
            highestBidderTeamId: existing.highestBidderTeamId || null,
            highestBidderTeamName: existing.highestBidderTeamName || null,
            bidStack: Array.isArray(existing.bidStack) ? existing.bidStack : [],
            biddingOpen: Boolean(existing.biddingOpen),
            timerDuration: Number(existing.timerDuration) || 30,
            timerRunning: Boolean(existing.timerRunning),
            timerEndsAt: existing.timerEndsAt || null,
            pausedSecondsLeft:
                existing.pausedSecondsLeft !== undefined && existing.pausedSecondsLeft !== null
                    ? Number(existing.pausedSecondsLeft)
                    : Number(existing.timerDuration) || 30,
            updatedAt: existing.updatedAt || Date.now()
        };
    }

    const duration = Number(existing.timerDuration) || 30;
    return {
        playerIndex: idx,
        playerId: currentPlayer?.id || null,
        currentBid: basePrice,
        highestBidderIndex: null,
        highestBidderTeamId: null,
        highestBidderTeamName: null,
        bidStack: [],
        biddingOpen: false,
        timerDuration: duration,
        timerRunning: false,
        timerEndsAt: null,
        pausedSecondsLeft: duration,
        updatedAt: Date.now()
    };
};

export const buildFloorBidEntry = ({
    highestBidderIndex,
    selectedTeamIndex,
    team,
    currentBid,
    newBid,
    delta,
    ownerName = 'Organizer Floor Bid'
}) => {
    const now = Date.now();
    return {
        id: `bid-${now}-${Math.random().toString(36).slice(2, 6)}`,
        bidderIndex: highestBidderIndex,
        selectedTeamIndex,
        teamId: team.id,
        teamName: team.name,
        teamColor: team.color || '#4f46e5',
        ownerName,
        bidAmount: currentBid,
        resultingBid: newBid,
        delta,
        timestamp: now
    };
};

export const buildNextLiveState = (liveState, patch = {}) => {
    const now = Date.now();
    return {
        ...liveState,
        ...patch,
        updatedAt: now
    };
};

export const startLiveCountdownPatch = (seconds) => {
    const now = Date.now();
    return {
        timerRunning: true,
        timerEndsAt: now + seconds * 1000,
        pausedSecondsLeft: seconds
    };
};

export const computeSecondsLeft = (liveState, nowMs = Date.now()) => {
    if (!liveState) return 30;
    if (liveState.timerRunning && liveState.timerEndsAt) {
        return Math.max(0, Math.ceil((Number(liveState.timerEndsAt) - nowMs) / 1000));
    }
    if (liveState.pausedSecondsLeft !== undefined && liveState.pausedSecondsLeft !== null) {
        return Math.max(0, Number(liveState.pausedSecondsLeft));
    }
    return Math.max(0, Number(liveState.timerDuration) || 30);
};

export const buildShareUrl = (auctionId, role = 'viewer') => {
    if (typeof window === 'undefined' || !auctionId) return '';
    const url = new URL(window.location.origin);
    url.searchParams.set('auctionId', auctionId);
    url.searchParams.set('role', role);
    return url.toString();
};

const readLocalRoomIndex = () => {
    try {
        const raw = localStorage.getItem(LOCAL_INDEX_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const writeLocalRoom = (auction) => {
    if (!auction?.id) return;
    try {
        localStorage.setItem(`${LOCAL_ROOM_PREFIX}${auction.id}`, JSON.stringify(auction));
        const index = readLocalRoomIndex().filter((entry) => entry?.id !== auction.id);
        index.unshift({
            id: auction.id,
            roomCode: auction.roomCode || '',
            name: auction.name || 'Player Auction',
            status: auction.status || 'LIVE',
            updatedAt: auction.updatedAt || Date.now()
        });
        localStorage.setItem(LOCAL_INDEX_KEY, JSON.stringify(index.slice(0, 20)));
    } catch (err) {
        console.warn('[AuctionRoom] Could not persist room to localStorage:', err);
    }

    const ch = safeChannel();
    if (ch) {
        try {
            ch.postMessage({ type: 'AUCTION_UPDATED', auction });
        } catch {
            // Ignore channel errors
        } finally {
            ch.close();
        }
    }
};

const syncLocalOrganizerAuctionIfMatch = async (updatedAuction) => {
    if (!updatedAuction?.id) return;
    try {
        const dbSaved = await auctionsDB.get().catch(() => null);
        if (dbSaved?.id === updatedAuction.id) {
            await auctionsDB.save(updatedAuction).catch(() => null);
        }
    } catch {
        // Ignore IDB sync errors
    }
};

export const readLocalRoom = (auctionId) => {
    if (!auctionId) return null;
    try {
        const raw = localStorage.getItem(`${LOCAL_ROOM_PREFIX}${auctionId}`);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

export const listLocalAuctionRooms = () => {
    const index = readLocalRoomIndex();
    return index
        .map((entry) => readLocalRoom(entry.id) || entry)
        .filter(Boolean)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
};

// Strip undefined deeply so Firestore setDoc/runTransaction never throws
const sanitizeForFirestore = (value) => {
    if (value === undefined) return null;
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((v) => sanitizeForFirestore(v));
    const out = {};
    for (const [k, v] of Object.entries(value)) {
        if (v !== undefined) {
            out[k] = sanitizeForFirestore(v);
        }
    }
    return out;
};

export const publishAuctionRoom = async (auction, { saveToLocalOrganizerDB = false } = {}) => {
    if (!auction?.id) return { auction, cloudSynced: false };
    const now = Date.now();
    const enriched = {
        ...auction,
        roomCode: auction.roomCode || generateRoomCode(),
        isPublic: auction.isPublic !== false,
        ownerUid: auction.ownerUid || auth.currentUser?.uid || null,
        liveState: createInitialLiveState(auction),
        updatedAt: now
    };

    writeLocalRoom(enriched);
    if (saveToLocalOrganizerDB) {
        await auctionsDB.save(enriched).catch(() => null);
    }

    if (!auth.currentUser || !enriched.ownerUid || enriched.ownerUid !== auth.currentUser.uid) {
        return { auction: enriched, cloudSynced: false };
    }

    try {
        const { history: _omitHeavyHistory, ...cloudPayload } = enriched;
        // Keep only the last 3 snapshots in cloud history to keep Firestore doc well below 1MB
        const trimmedHistory = Array.isArray(enriched.history) ? enriched.history.slice(-3) : [];
        await Promise.race([
            setDoc(
                doc(db, AUCTIONS_COLLECTION, enriched.id),
                sanitizeForFirestore({ ...cloudPayload, history: trimmedHistory }),
                { merge: true }
            ),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Cloud sync timed out')), 4000))
        ]);
        return { auction: enriched, cloudSynced: true };
    } catch (err) {
        console.warn('[AuctionRoom] Cloud sync skipped/failed, local room sync active:', err?.message || err);
        return { auction: enriched, cloudSynced: false, cloudError: err?.message || 'Cloud sync unavailable' };
    }
};

export const findAuctionByRoomCodeOrId = async (codeOrId) => {
    const trimmed = String(codeOrId || '').trim();
    if (!trimmed) return null;
    const upperCode = normalizeRoomCode(trimmed);

    // 1. Check localStorage rooms first (instant & supports local multi-tab testing)
    const directLocal = readLocalRoom(trimmed);
    if (directLocal) return directLocal;

    const localList = listLocalAuctionRooms();
    const localByCode = localList.find(
        (r) => r?.id === trimmed || (r?.roomCode && normalizeRoomCode(r.roomCode) === upperCode)
    );
    if (localByCode) return localByCode;

    // 2. Check active local IndexedDB auction
    const dbSaved = await auctionsDB.get().catch(() => null);
    if (
        dbSaved &&
        (dbSaved.id === trimmed || (dbSaved.roomCode && normalizeRoomCode(dbSaved.roomCode) === upperCode))
    ) {
        return dbSaved;
    }

    // 3. Query Firestore by direct doc ID
    try {
        const byIdSnap = await getDoc(doc(db, AUCTIONS_COLLECTION, trimmed));
        if (byIdSnap.exists()) {
            const data = { id: byIdSnap.id, ...byIdSnap.data() };
            writeLocalRoom(data);
            return data;
        }
    } catch {
        // Continue to roomCode query
    }

    // 4. Query Firestore by roomCode
    try {
        const q = query(
            collection(db, AUCTIONS_COLLECTION),
            where('roomCode', '==', upperCode),
            where('isPublic', '==', true),
            limit(1)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
            const d = snap.docs[0];
            const data = { id: d.id, ...d.data() };
            writeLocalRoom(data);
            return data;
        }
    } catch (err) {
        console.warn('[AuctionRoom] Firestore room lookup failed:', err?.message || err);
    }

    return null;
};

export const fetchPublicAuctionRooms = async () => {
    const byId = new Map();
    listLocalAuctionRooms().forEach((room) => {
        if (room?.id && room.status && room.status !== 'DRAFT') {
            byId.set(room.id, room);
        }
    });

    const dbSaved = await auctionsDB.get().catch(() => null);
    if (dbSaved?.id && dbSaved.status && dbSaved.status !== 'DRAFT' && !byId.has(dbSaved.id)) {
        byId.set(dbSaved.id, dbSaved);
    }

    try {
        const q = query(
            collection(db, AUCTIONS_COLLECTION),
            where('isPublic', '==', true),
            limit(20)
        );
        const snap = await getDocs(q);
        snap.docs.forEach((d) => {
            const data = { id: d.id, ...d.data() };
            if (data.status === 'DRAFT') return;
            const prev = byId.get(data.id);
            if (!prev || (data.updatedAt || 0) >= (prev.updatedAt || 0)) {
                byId.set(data.id, data);
            }
        });
    } catch {
        // Offline or rules not deployed yet; local rooms still available
    }

    return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
};

export const subscribeToAuctionRoom = (auctionId, onUpdate, onError) => {
    if (!auctionId) return () => {};

    let latestUpdatedAt = 0;
    const emitIfFresher = (nextAuction) => {
        if (!nextAuction?.id) return;
        const ts = Number(nextAuction.updatedAt) || 0;
        if (ts >= latestUpdatedAt) {
            latestUpdatedAt = ts;
            onUpdate(nextAuction);
        }
    };

    const initialLocal = readLocalRoom(auctionId);
    if (initialLocal) {
        emitIfFresher(initialLocal);
    }

    const ch = safeChannel();
    const onChannelMessage = (event) => {
        const msg = event?.data;
        if (msg?.type === 'AUCTION_UPDATED' && msg.auction?.id === auctionId) {
            emitIfFresher(msg.auction);
        }
    };
    if (ch) {
        ch.addEventListener('message', onChannelMessage);
    }

    const onStorage = (event) => {
        if (event.key === `${LOCAL_ROOM_PREFIX}${auctionId}` && event.newValue) {
            try {
                emitIfFresher(JSON.parse(event.newValue));
            } catch {
                // Ignore parse error
            }
        }
    };
    if (typeof window !== 'undefined') {
        window.addEventListener('storage', onStorage);
    }

    let unsubFirestore = () => {};
    try {
        unsubFirestore = onSnapshot(
            doc(db, AUCTIONS_COLLECTION, auctionId),
            (snap) => {
                if (snap.exists()) {
                    const data = { id: snap.id, ...snap.data() };
                    writeLocalRoom(data);
                    emitIfFresher(data);
                }
            },
            (err) => {
                if (!readLocalRoom(auctionId) && onError) {
                    onError(err);
                }
            }
        );
    } catch (err) {
        if (!readLocalRoom(auctionId) && onError) {
            onError(err);
        }
    }

    return () => {
        unsubFirestore();
        if (ch) {
            ch.removeEventListener('message', onChannelMessage);
            ch.close();
        }
        if (typeof window !== 'undefined') {
            window.removeEventListener('storage', onStorage);
        }
    };
};

const applyTeamBidMutation = (auction, { teamId, amount = 0, atBasePrice = false, ownerName = '' }) => {
    if (!auction || auction.status !== 'LIVE') {
        throw new Error('This auction is not live right now.');
    }

    const teams = Array.isArray(auction.teams) ? auction.teams : [];
    const players = Array.isArray(auction.players) ? auction.players : [];
    const idx = Math.max(0, Number(auction.currentPlayerIndex) || 0);
    const currentPlayer = players[idx];
    if (!currentPlayer) {
        throw new Error('No active player on the block.');
    }
    if (currentPlayer.status === 'SOLD' || teams.some((t) => (t.players || []).some((p) => p.id === currentPlayer.id))) {
        throw new Error(`${currentPlayer.name} has already been sold.`);
    }

    const live = createInitialLiveState(auction);
    if (!live.biddingOpen) {
        throw new Error('Waiting for Organizer to start bidding for this player.');
    }

    const teamIndex = teams.findIndex((t) => t.id === teamId);
    if (teamIndex === -1) {
        throw new Error('Team not found in this auction.');
    }
    const team = teams[teamIndex];

    if (live.highestBidderTeamId === team.id || live.highestBidderIndex === teamIndex) {
        throw new Error(`${team.name} already holds the highest bid.`);
    }

    const playerBasePrice = Number(currentPlayer.basePrice ?? auction.config?.basePrice ?? 0) || 0;
    const isOpeningBid = live.highestBidderIndex === null && live.highestBidderTeamId === null;
    const newBid = atBasePrice
        ? playerBasePrice
        : isOpeningBid && live.currentBid === playerBasePrice && Number(amount) === 0
            ? playerBasePrice
            : Number(live.currentBid) + Number(amount);

    if (newBid < playerBasePrice) {
        throw new Error(`Bid cannot be below base price (₹${playerBasePrice}).`);
    }
    if (!isOpeningBid && newBid <= Number(live.currentBid)) {
        throw new Error(`Bid must exceed current bid (₹${live.currentBid}).`);
    }
    if (newBid > Number(team.purse)) {
        throw new Error(`${team.name} does not have enough remaining purse (₹${team.purse}).`);
    }

    const now = Date.now();
    const bidEntry = {
        id: `bid-${now}-${Math.random().toString(36).slice(2, 6)}`,
        bidderIndex: live.highestBidderIndex,
        selectedTeamIndex: teamIndex,
        teamId: team.id,
        teamName: team.name,
        teamColor: team.color || '#4f46e5',
        ownerName: ownerName || team.claimedByName || 'Team Owner',
        bidAmount: live.currentBid,
        resultingBid: newBid,
        delta: atBasePrice ? playerBasePrice : Number(amount),
        timestamp: now
    };

    const nextLiveState = {
        ...live,
        currentBid: newBid,
        highestBidderIndex: teamIndex,
        highestBidderTeamId: team.id,
        highestBidderTeamName: team.name,
        bidStack: [...(live.bidStack || []), bidEntry].slice(-40),
        updatedAt: now
    };

    return {
        ...auction,
        liveState: nextLiveState,
        updatedAt: now
    };
};

export const placeTeamOwnerBid = async ({
    auctionId,
    teamId,
    amount = 0,
    atBasePrice = false,
    ownerName = ''
}) => {
    const localCurrent = readLocalRoom(auctionId) || (await auctionsDB.get().catch(() => null));
    let updatedAuction = null;

    // Try Firestore atomic transaction first if cloud doc exists & user signed in
    try {
        const ref = doc(db, AUCTIONS_COLLECTION, auctionId);
        const snap = await getDoc(ref);
        if (snap.exists()) {
            updatedAuction = await runTransaction(db, async (tx) => {
                const txSnap = await tx.get(ref);
                if (!txSnap.exists()) throw new Error('Auction room not found.');
                const current = { id: txSnap.id, ...txSnap.data() };
                const mutated = applyTeamBidMutation(current, { teamId, amount, atBasePrice, ownerName });
                tx.update(
                    ref,
                    sanitizeForFirestore({
                        liveState: mutated.liveState,
                        updatedAt: mutated.updatedAt
                    })
                );
                return mutated;
            });
            writeLocalRoom(updatedAuction);
            await syncLocalOrganizerAuctionIfMatch(updatedAuction);
            return updatedAuction;
        }
    } catch (err) {
        // Re-throw validation errors immediately (purse, bidding closed, already highest, etc.)
        const code = err?.code || '';
        if (code !== 'permission-denied' && code !== 'unavailable' && !String(err?.message || '').includes('offline')) {
            if (!localCurrent) throw err;
            // If it's our own validation error, throw it
            if (/not live|already been sold|Waiting for Organizer|already holds|cannot be below|must exceed|enough remaining purse|Team not found/i.test(err?.message || '')) {
                throw err;
            }
        }
    }

    if (!localCurrent || localCurrent.id !== auctionId) {
        throw new Error('Could not find the live auction room.');
    }
    updatedAuction = applyTeamBidMutation(localCurrent, { teamId, amount, atBasePrice, ownerName });
    writeLocalRoom(updatedAuction);
    await syncLocalOrganizerAuctionIfMatch(updatedAuction);
    return updatedAuction;
};

export const claimAuctionTeam = async ({ auctionId, teamId, pin = '', ownerUid = null, ownerName = 'Team Owner' }) => {
    const mutateClaim = (auction) => {
        const teams = Array.isArray(auction?.teams) ? auction.teams : [];
        const target = teams.find((t) => t.id === teamId);
        if (!target) throw new Error('Selected team was not found.');

        if (target.ownerPin && String(target.ownerPin).trim() !== String(pin || '').trim()) {
            throw new Error('Incorrect Team PIN. Ask the Organizer for the team passcode.');
        }

        const now = Date.now();
        return {
            ...auction,
            teams: teams.map((t) =>
                t.id === teamId
                    ? {
                        ...t,
                        claimedByUid: ownerUid || t.claimedByUid || `guest-${now}`,
                        claimedByName: String(ownerName || '').trim() || t.claimedByName || 'Team Owner',
                        claimedAt: now
                    }
                    : t
            ),
            updatedAt: now
        };
    };

    try {
        const ref = doc(db, AUCTIONS_COLLECTION, auctionId);
        const snap = await getDoc(ref);
        if (snap.exists()) {
            const updated = await runTransaction(db, async (tx) => {
                const txSnap = await tx.get(ref);
                if (!txSnap.exists()) throw new Error('Auction room not found.');
                const mutated = mutateClaim({ id: txSnap.id, ...txSnap.data() });
                tx.update(ref, sanitizeForFirestore({ teams: mutated.teams, updatedAt: mutated.updatedAt }));
                return mutated;
            });
            writeLocalRoom(updated);
            await syncLocalOrganizerAuctionIfMatch(updated);
            return updated;
        }
    } catch (err) {
        if (/Incorrect Team PIN|not found/i.test(err?.message || '')) throw err;
    }

    const local = readLocalRoom(auctionId) || (await auctionsDB.get().catch(() => null));
    if (!local) throw new Error('Auction room not found.');
    const updated = mutateClaim(local);
    writeLocalRoom(updated);
    await syncLocalOrganizerAuctionIfMatch(updated);
    return updated;
};

export const updateTeamSquadManagement = async ({ auctionId, teamId, squadRoles = {}, squadNotes = '' }) => {
    const mutateSquad = (auction) => {
        const teams = Array.isArray(auction?.teams) ? auction.teams : [];
        const exists = teams.some((t) => t.id === teamId);
        if (!exists) throw new Error('Team not found.');
        const now = Date.now();
        return {
            ...auction,
            teams: teams.map((t) =>
                t.id === teamId
                    ? {
                        ...t,
                        squadRoles,
                        squadNotes: String(squadNotes || '')
                    }
                    : t
            ),
            updatedAt: now
        };
    };

    try {
        const ref = doc(db, AUCTIONS_COLLECTION, auctionId);
        const snap = await getDoc(ref);
        if (snap.exists()) {
            const updated = await runTransaction(db, async (tx) => {
                const txSnap = await tx.get(ref);
                if (!txSnap.exists()) throw new Error('Auction room not found.');
                const mutated = mutateSquad({ id: txSnap.id, ...txSnap.data() });
                tx.update(ref, sanitizeForFirestore({ teams: mutated.teams, updatedAt: mutated.updatedAt }));
                return mutated;
            });
            writeLocalRoom(updated);
            await syncLocalOrganizerAuctionIfMatch(updated);
            return updated;
        }
    } catch {
        // Fallback to local sync
    }

    const local = readLocalRoom(auctionId) || (await auctionsDB.get().catch(() => null));
    if (!local) throw new Error('Auction room not found.');
    const updated = mutateSquad(local);
    writeLocalRoom(updated);
    await syncLocalOrganizerAuctionIfMatch(updated);
    return updated;
};
