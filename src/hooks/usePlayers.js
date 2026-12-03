import { useState, useEffect, useCallback, useRef } from 'react';
import { playersDB } from '../utils/db';
import { auth } from '../firebase';
import { fetchPublicPlayersByIds, getPlayerRefId } from '../utils/syncService';

/**
 * Custom hook to provide a centralized player lookup map.
 * Fetches local players and lazily resolves missing roster players via safe `publicPlayers`.
 */
export const usePlayerMap = () => {
    const [playerMap, setPlayerMap] = useState({});
    const [loading, setLoading] = useState(true);
    const playerMapRef = useRef({});
    const checkedPublicIdsRef = useRef(new Set());

    useEffect(() => {
        playerMapRef.current = playerMap;
    }, [playerMap]);

    const loadPlayers = async (isManual = false) => {
        try {
            const allPlayers = await playersDB.getAll();
            const pMap = allPlayers.reduce((acc, p) => {
                acc[p.id] = p;
                return acc;
            }, {});
            console.log(`[PlayerMap] ${isManual ? 'Refreshed' : 'Loaded'} ${allPlayers.length} players. Keys:`, Object.keys(pMap));
            setPlayerMap(prev => {
                const next = { ...prev, ...pMap };
                playerMapRef.current = next;
                return next;
            });
            setLoading(false);
        } catch (error) {
            console.error("Failed to load players for map:", error);
            setLoading(false);
        }
    };

    const ensurePlayersLoaded = useCallback(async (refs = []) => {
        if (!auth.currentUser) return;
        const ids = Array.from(new Set((refs || []).map(getPlayerRefId).filter(Boolean)));
        const missingIds = ids.filter(
            id => !playerMapRef.current[id] && !checkedPublicIdsRef.current.has(id)
        );
        if (missingIds.length === 0) return;

        const publicMap = await fetchPublicPlayersByIds(missingIds);
        missingIds.forEach(id => checkedPublicIdsRef.current.add(id));
        if (Object.keys(publicMap).length > 0) {
            setPlayerMap(prev => {
                const next = { ...publicMap, ...prev };
                playerMapRef.current = next;
                return next;
            });
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadPlayers();
    }, []);

    const resolvePlayer = (playerRef, fallbackNames = null) => {
        if (!playerRef) return { name: 'Empty' };
        const id = getPlayerRefId(playerRef);
        if (!id) return { name: 'Invalid ID' };

        const player = playerMap[id];
        if (!player) {
            const fallbackName = (typeof playerRef === 'object' ? playerRef?.name : null) || fallbackNames?.[id] || null;
            if (!fallbackName && !loading && Object.keys(playerMap).length > 0) {
                console.warn(`[PlayerMap] Resolution Fail: ${id} not found in keys:`, Object.keys(playerMap));
            }
            return { id, name: fallbackName || 'Unknown' };
        }
        return player;
    };

    const resolvePlayers = (refs, fallbackNames = null) => (refs || []).map(ref => resolvePlayer(ref, fallbackNames));

    return {
        playerMap,
        resolvePlayer,
        resolvePlayers,
        ensurePlayersLoaded,
        loading,
        refreshPlayerMap: () => loadPlayers(true)
    };
};
