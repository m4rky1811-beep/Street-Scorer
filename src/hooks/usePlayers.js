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
        const ids = Array.from(new Set((refs || []).map(getPlayerRefId).filter(Boolean)));
        const missingIds = ids.filter(
            id => !playerMapRef.current[id] && !checkedPublicIdsRef.current.has(id)
        );
        if (missingIds.length === 0) return playerMapRef.current;

        const cachedLocalMap = await playersDB.getPublicDisplayByIds(missingIds).catch(() => ({}));
        const stillMissing = missingIds.filter(id => !cachedLocalMap[id]);
        const publicMap = auth.currentUser && stillMissing.length > 0
            ? await fetchPublicPlayersByIds(stillMissing).catch(() => ({}))
            : {};

        if (auth.currentUser) {
            missingIds.forEach(id => checkedPublicIdsRef.current.add(id));
        } else {
            Object.keys(cachedLocalMap).forEach(id => checkedPublicIdsRef.current.add(id));
        }

        const mergedFound = { ...publicMap, ...cachedLocalMap };
        if (Object.keys(mergedFound).length > 0) {
            const next = { ...mergedFound, ...playerMapRef.current };
            playerMapRef.current = next;
            setPlayerMap(next);
            return next;
        }
        return playerMapRef.current;
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadPlayers();
    }, []);

    const cleanName = (value) => {
        const text = String(value || '').trim();
        if (!text || /^unknown(\s+player)?$/i.test(text)) return '';
        return text;
    };

    const resolvePlayer = (playerRef, fallbackNames = null) => {
        if (!playerRef) return { name: 'Empty' };
        const id = getPlayerRefId(playerRef);
        if (!id) return { name: 'Invalid ID' };

        const player = playerMap[id];
        if (!player) {
            const refName = typeof playerRef === 'object'
                ? cleanName(playerRef?.fullName || playerRef?.name || playerRef?.resolvedPlayer?.fullName || playerRef?.resolvedPlayer?.name)
                : '';
            const fallbackName = refName || cleanName(fallbackNames?.[id]);
            if (!fallbackName && !loading && Object.keys(playerMap).length > 0) {
                console.warn(`[PlayerMap] Resolution Fail: ${id} not found in keys:`, Object.keys(playerMap));
            }
            return { id, name: fallbackName || 'Unknown' };
        }
        const resolvedName = cleanName(player.fullName || player.name || player.displayName) || cleanName(fallbackNames?.[id]);
        return { ...player, name: resolvedName || player.name || 'Unknown' };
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
