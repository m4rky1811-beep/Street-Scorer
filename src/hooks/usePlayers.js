import { useState, useEffect } from 'react';
import { playersDB } from '../utils/db';

/**
 * Custom hook to provide a centralized player lookup map.
 * Fetches all players and returns a map indexed by player ID.
 */
export const usePlayerMap = () => {
    const [playerMap, setPlayerMap] = useState({});
    const [loading, setLoading] = useState(true);

    const loadPlayers = async (isManual = false) => {
        try {
            const allPlayers = await playersDB.getAll();
            const pMap = allPlayers.reduce((acc, p) => {
                acc[p.id] = p;
                return acc;
            }, {});
            console.log(`[PlayerMap] ${isManual ? 'Refreshed' : 'Loaded'} ${allPlayers.length} players. Keys:`, Object.keys(pMap));
            setPlayerMap(pMap);
            setLoading(false);
        } catch (error) {
            console.error("Failed to load players for map:", error);
            setLoading(false);
        }
    };

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadPlayers();
    }, []);

    const resolvePlayer = (playerRef) => {
        if (!playerRef) return { name: 'Empty' };
        const id = typeof playerRef === 'string' ? playerRef : playerRef.id;
        if (!id) return { name: 'Invalid ID' };

        const player = playerMap[id];
        if (!player) {
            if (!loading && Object.keys(playerMap).length > 0) {
                console.warn(`[PlayerMap] Resolution Fail: ${id} not found in keys:`, Object.keys(playerMap));
            }
            return { id, name: 'Unknown' };
        }
        return player;
    };

    const resolvePlayers = (refs) => (refs || []).map(ref => resolvePlayer(ref));

    return { playerMap, resolvePlayer, resolvePlayers, loading, refreshPlayerMap: () => loadPlayers(true) };
};
