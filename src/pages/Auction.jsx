import React, { useCallback, useEffect, useState } from 'react';
import { auth } from '../firebase';
import { auctionsDB, playersDB, teamsDB, tournamentsDB } from '../utils/db';
import {
    assertUniqueRegisteredTournamentPlayers,
    fetchTournamentById,
    syncTeam,
    syncTournament
} from '../utils/syncService';
import {
    createInitialLiveState,
    findAuctionByRoomCodeOrId,
    generateRoomCode,
    publishAuctionRoom,
    readLocalRoom,
    subscribeToAuctionRoom
} from '../utils/auctionRoomService';
import { splitTeamsIntoGroups } from '../utils/tournamentUtils';
import { Button, ConfirmDialog } from '../components/Common';
import { useToast } from '../components/Feedback';
import { useBackHandler } from '../utils/backNavigation';
import { AuctionRoleHub } from '../components/Auction/AuctionRoleHub';
import { AuctionSetup } from '../components/Auction/AuctionSetup';
import { AuctionLive } from '../components/Auction/AuctionLive';
import { AuctionResults } from '../components/Auction/AuctionResults';
import { AuctionTeamOwner } from '../components/Auction/AuctionTeamOwner';
import { AuctionPublicViewer } from '../components/Auction/AuctionPublicViewer';

export const Auction = ({
    initialAuctionId = null,
    initialRole = null,
    onHome,
    onOpenTournament,
    onRequireSignIn = null
}) => {
    const [activeRole, setActiveRole] = useState(() => {
        if (initialAuctionId && (initialRole === 'owner' || initialRole === 'viewer')) {
            return initialRole;
        }
        return null;
    });
    const [auction, setAuction] = useState(null);
    const [joinedAuction, setJoinedAuction] = useState(null);
    const [loading, setLoading] = useState(true);
    const [deepLinkError, setDeepLinkError] = useState('');
    const [syncInfo, setSyncInfo] = useState(null);
    const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const { showToast } = useToast();

    // Load Organizer's local auction and handle deep links (?auctionId=...&role=...)
    useEffect(() => {
        let active = true;
        const init = async () => {
            try {
                const saved = await auctionsDB.get().catch(() => null);
                if (active && saved) {
                    setAuction(saved);
                }

                if (initialAuctionId && (initialRole === 'owner' || initialRole === 'viewer')) {
                    const found = await findAuctionByRoomCodeOrId(initialAuctionId);
                    if (active) {
                        if (found) {
                            setJoinedAuction(found);
                            setActiveRole(initialRole);
                            setDeepLinkError('');
                        } else {
                            setDeepLinkError('Auction room not found or no longer active.');
                            setActiveRole(null);
                        }
                    }
                }
            } finally {
                if (active) setLoading(false);
            }
        };
        init();
        return () => { active = false; };
    }, [initialAuctionId, initialRole]);

    // Subscribe to live room updates for Team Owner / Public Viewer
    const joinedAuctionId = (activeRole === 'owner' || activeRole === 'viewer') ? joinedAuction?.id : null;
    useEffect(() => {
        if (!joinedAuctionId) return undefined;
        return subscribeToAuctionRoom(
            joinedAuctionId,
            (nextAuction) => {
                setJoinedAuction(nextAuction);
            },
            (err) => {
                console.warn('[Auction] Room subscription warning:', err?.message || err);
            }
        );
    }, [joinedAuctionId]);

    // Subscribe to incoming Team Owner bids & squad updates when Organizer is LIVE
    const organizerLiveId = activeRole === 'organizer' && auction?.status === 'LIVE' ? auction?.id : null;
    useEffect(() => {
        if (!organizerLiveId) return undefined;
        return subscribeToAuctionRoom(organizerLiveId, (nextAuction) => {
            setAuction((prev) => {
                if (!prev || prev.id !== nextAuction.id) return prev;
                if ((nextAuction.updatedAt || 0) <= (prev.updatedAt || 0)) return prev;
                const merged = {
                    ...prev,
                    teams: nextAuction.teams || prev.teams,
                    liveState: nextAuction.liveState || prev.liveState,
                    updatedAt: nextAuction.updatedAt
                };
                auctionsDB.save(merged).catch(() => null);
                return merged;
            });
        });
    }, [organizerLiveId]);

    const saveAuction = useCallback(async (newAuction) => {
        setAuction(newAuction);
        if (newAuction?.status === 'DRAFT') {
            await auctionsDB.save(newAuction);
            return;
        }
        const result = await publishAuctionRoom(newAuction, { saveToLocalOrganizerDB: true });
        setAuction(result.auction);
        setSyncInfo({ cloudSynced: result.cloudSynced, cloudError: result.cloudError || null });
    }, []);

    // Ensure legacy single-device 'current-auction' gets a unique room ID & code when Organizer opens it
    const handleEnterOrganizer = async () => {
        if (auction && auction.status !== 'DRAFT' && (!auction.roomCode || auction.id === 'current-auction')) {
            const { generateId } = await import('../utils/utils');
            const upgraded = {
                ...auction,
                id: auction.id === 'current-auction' ? `auction-${generateId()}` : auction.id,
                roomCode: auction.roomCode || generateRoomCode(),
                isPublic: true,
                ownerUid: auction.ownerUid || auth.currentUser?.uid || null,
                liveState: createInitialLiveState(auction)
            };
            setAuction(upgraded);
            setActiveRole('organizer');
            saveAuction(upgraded).catch(() => null);
            return;
        }
        if (auction && auction.status !== 'DRAFT') {
            const latestRoom = readLocalRoom(auction.id);
            const freshest = (latestRoom && (latestRoom.updatedAt || 0) > (auction.updatedAt || 0))
                ? latestRoom
                : auction;
            setAuction(freshest);
            setActiveRole('organizer');
            saveAuction(freshest).catch(() => null);
            return;
        }
        setActiveRole('organizer');
    };

    const handleJoinAsRole = (targetAuction, role) => {
        setJoinedAuction(targetAuction);
        setActiveRole(role);
    };

    const handleBackToRoles = () => {
        setActiveRole(null);
        setJoinedAuction(null);
        setDeepLinkError('');
        if (typeof window !== 'undefined' && window.location.search.includes('auctionId=')) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('auctionId');
            cleanUrl.searchParams.delete('role');
            window.history.replaceState({}, '', cleanUrl.toString());
        }
    };

    useBackHandler(Boolean(activeRole), () => {
        handleBackToRoles();
        return true;
    });

    const handleSetupComplete = async (setupData) => {
        const { generateId } = await import('../utils/utils');

        const auctionPlayers = [];
        for (const entry of setupData.players) {
            const isObjectEntry = Boolean(entry && typeof entry === 'object');
            const rawName = isObjectEntry ? entry.name : entry;
            const trimmedName = String(rawName || '').trim();
            if (!trimmedName) continue;

            if (isObjectEntry && entry.id) {
                const resolvedBase = Number(entry.basePrice);
                auctionPlayers.push({
                    id: entry.id,
                    name: trimmedName,
                    ...(entry.username ? { username: entry.username } : {}),
                    ...(entry.profilePhotoUrl ? { profilePhotoUrl: entry.profilePhotoUrl } : {}),
                    isRegistered: entry.isRegistered !== false,
                    ...(Number.isFinite(resolvedBase) && resolvedBase >= 0 ? { basePrice: resolvedBase } : {}),
                    ...(entry.priceCategory ? { priceCategory: entry.priceCategory } : {}),
                    ...(entry.isCustomPrice ? { isCustomPrice: true } : {}),
                    status: 'UNSOLD',
                    bid: 0,
                    soldTo: null
                });
                continue;
            }

            const id = generateId();
            const playerRecord = {
                id,
                name: trimmedName,
                ownerUid: null,
                createdAt: Date.now(),
                stats: {
                    batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0 },
                    bowling: { innings: 0, wickets: 0, runsConceded: 0, ballsBowled: 0, maidens: 0 }
                },
                badges: []
            };
            await playersDB.save(playerRecord);
            auctionPlayers.push({
                id,
                name: trimmedName,
                isRegistered: false,
                status: 'UNSOLD',
                bid: 0,
                soldTo: null
            });
        }

        const resolvedAuctionName = String(setupData.auctionName || '').trim()
            || (setupData.tournamentName ? `${setupData.tournamentName} Auction` : 'Player Auction');

        const newAuction = {
            id: `auction-${generateId()}`,
            roomCode: generateRoomCode(),
            isPublic: true,
            ownerUid: auth.currentUser?.uid || null,
            name: resolvedAuctionName,
            mode: setupData.mode || 'independent',
            tournamentId: setupData.tournamentId || null,
            tournamentName: setupData.tournamentName || null,
            ...(setupData.tournamentMeta ? { tournamentMeta: setupData.tournamentMeta } : {}),
            status: 'LIVE',
            teams: setupData.teams.map((teamEntry) => {
                const isTeamObj = Boolean(teamEntry && typeof teamEntry === 'object');
                const customPurse = isTeamObj && Number(teamEntry.purse) > 0
                    ? Number(teamEntry.purse)
                    : setupData.budget;
                return {
                    id: (isTeamObj && teamEntry.id) ? teamEntry.id : generateId(),
                    name: String(isTeamObj ? teamEntry.name : teamEntry).trim(),
                    ...(isTeamObj && teamEntry.logoUrl ? { logoUrl: teamEntry.logoUrl } : {}),
                    ...(isTeamObj && teamEntry.color ? { color: teamEntry.color } : {}),
                    ...(isTeamObj && teamEntry.ownerPin ? { ownerPin: String(teamEntry.ownerPin).trim() } : {}),
                    purse: customPurse,
                    initialPurse: customPurse,
                    players: []
                };
            }),
            players: auctionPlayers,
            currentPlayerIndex: 0,
            config: {
                basePrice: setupData.basePrice || 0,
                startingBudget: setupData.budget,
                ...(Array.isArray(setupData.priceCategories) ? { priceCategories: setupData.priceCategories } : {})
            },
            history: []
        };
        newAuction.liveState = createInitialLiveState(newAuction);
        await saveAuction(newAuction);
    };

    const handleSaveDraft = async (draftData) => {
        if (auction && auction.status !== 'DRAFT') return;
        const persisted = await auctionsDB.get();
        if (persisted && persisted.status !== 'DRAFT') return;

        const draftAuction = {
            id: 'current-auction',
            status: 'DRAFT',
            ...draftData,
            updatedAt: Date.now()
        };
        setAuction(draftAuction);
        await auctionsDB.save(draftAuction);
    };

    const handleDiscardDraft = async () => {
        const persisted = await auctionsDB.get();
        if (!persisted) {
            if (!auction || auction.status === 'DRAFT') {
                setAuction(null);
            }
            return;
        }
        if (persisted.status !== 'DRAFT') return;

        await auctionsDB.delete();
        setAuction(null);
    };

    const handleAuctionUpdate = useCallback((updatedAuction) => {
        saveAuction(updatedAuction);
    }, [saveAuction]);

    const handleUndoPlayer = () => {
        if (auction?.convertedTournamentId) {
            showToast('This auction has already been converted into a tournament.', 'info');
            return;
        }
        if (!auction.history || auction.history.length === 0) return;

        const newHistory = [...auction.history];
        const lastState = newHistory.pop();

        const restored = {
            ...lastState,
            history: newHistory
        };
        restored.liveState = createInitialLiveState({ ...restored, liveState: null });
        saveAuction(restored);
    };

    const handleReAuction = (selectedIds = null) => {
        if (auction?.convertedTournamentId) {
            showToast('This auction has already been converted into a tournament.', 'info');
            return;
        }
        const soldPlayerIds = new Set();
        (auction.teams || []).forEach((team) => {
            (team.players || []).forEach((p) => {
                if (p?.id) soldPlayerIds.add(p.id);
            });
        });

        const allUnsold = (auction.players || []).filter(
            (p) => p && p.status !== 'SOLD' && !soldPlayerIds.has(p.id)
        );

        const targetIdSet = Array.isArray(selectedIds) && selectedIds.length > 0
            ? new Set(selectedIds)
            : null;

        const selectedUnsold = targetIdSet
            ? allUnsold.filter((p) => targetIdSet.has(p.id))
            : allUnsold;

        if (selectedUnsold.length === 0) {
            showToast('Select at least one unsold player to re-auction.', 'info');
            return;
        }

        const selectedIdsSet = new Set(selectedUnsold.map((p) => p.id));
        const untouchedPlayers = (auction.players || []).filter((p) => p && !selectedIdsSet.has(p.id));
        const resetReAuctionPlayers = selectedUnsold.map((p) => ({
            ...p,
            status: 'UNSOLD',
            bid: 0,
            soldTo: null,
            soldToTeamId: null
        }));

        const nextPlayers = [...untouchedPlayers, ...resetReAuctionPlayers];
        const nextIndex = untouchedPlayers.length;
        const updated = {
            ...auction,
            status: 'LIVE',
            players: nextPlayers,
            currentPlayerIndex: nextIndex
        };
        updated.liveState = createInitialLiveState({ ...updated, liveState: null });
        saveAuction(updated);
    };

    const handleOpenConvertedTournament = async () => {
        const targetId = auction?.convertedTournamentId;
        if (!targetId) return;
        let tour = await tournamentsDB.getById(targetId).catch(() => null);
        if (!tour) {
            tour = await fetchTournamentById(targetId).catch(() => null);
        }
        if (tour && onOpenTournament) {
            onOpenTournament(tour);
        } else {
            showToast('Could not locate the created tournament locally. Open Tournaments to view it.', 'warning');
        }
    };

    const handleConvertToTournament = async (tourConfig) => {
        if (!auction || auction.mode !== 'new-tournament') return null;

        if (auction.convertedTournamentId) {
            await handleOpenConvertedTournament();
            return null;
        }

        const currentUid = auth.currentUser?.uid || null;
        const targetTournamentId = auction.pendingConversion?.tournamentId || `tour-${Date.now()}`;
        const pendingCreatedAt = auction.pendingConversion?.createdAt || new Date().toISOString();

        let workingAuction = {
            ...auction,
            pendingConversion: {
                tournamentId: targetTournamentId,
                createdAt: pendingCreatedAt,
                startedAt: Date.now()
            }
        };
        await saveAuction(workingAuction);

        const [existingTeams, localPlayers] = await Promise.all([
            teamsDB.getAll().catch(() => []),
            playersDB.getAll().catch(() => [])
        ]);

        const existingTeamsById = new Map((existingTeams || []).map((t) => [t?.id, t]));
        const auctionPlayersById = new Map((workingAuction.players || []).map((p) => [p?.id, p]));
        const localPlayersById = new Map((localPlayers || []).map((p) => [p?.id, p]));

        const nowMs = Date.now();
        const convertedTeams = [];
        let allTeamsSyncedOnCloud = Boolean(currentUid);

        for (const aTeam of workingAuction.teams || []) {
            const existing = existingTeamsById.get(aTeam.id);
            const seenPlayerIds = new Set();
            const rosterPlayers = [];
            const playerNames = { ...(existing?.playerNames || {}) };

            (aTeam.players || []).forEach((bought) => {
                const pid = bought?.id;
                if (!pid || seenPlayerIds.has(pid)) return;
                seenPlayerIds.add(pid);
                rosterPlayers.push({ id: pid });

                const aPlayer = auctionPlayersById.get(pid);
                const lPlayer = localPlayersById.get(pid);
                const resolvedName = aPlayer?.name || bought?.name || lPlayer?.fullName || lPlayer?.name;
                if (resolvedName) {
                    playerNames[pid] = resolvedName;
                }
            });

            const teamRecord = {
                ...(existing || {}),
                id: aTeam.id,
                name: String(aTeam.name || '').trim(),
                logoUrl: aTeam.logoUrl || existing?.logoUrl || '',
                color: aTeam.color || existing?.color || '#4f46e5',
                ownerUid: existing?.ownerUid || currentUid || null,
                players: rosterPlayers,
                memberPlayerIds: rosterPlayers.map((p) => p.id),
                playerNames,
                memberUids: Array.from(new Set([
                    ...(Array.isArray(existing?.memberUids) ? existing.memberUids : []),
                    currentUid
                ].filter(Boolean))),
                createdAt: existing?.createdAt || nowMs,
                updatedAt: nowMs
            };

            let teamSynced = false;
            if (currentUid) {
                try {
                    teamSynced = await syncTeam(teamRecord);
                } catch {
                    teamSynced = false;
                }
            }
            if (!teamSynced) {
                allTeamsSyncedOnCloud = false;
            }

            if (existing) {
                await teamsDB.update({ ...teamRecord, isDirty: teamSynced ? 0 : 1 }, true);
            } else {
                await teamsDB.add({ ...teamRecord, isDirty: teamSynced ? 0 : 1 }, true);
            }
            convertedTeams.push(teamRecord);
        }

        const formatChoice = tourConfig.format || 'LEAGUE';
        const isGroupLeague = formatChoice === 'LEAGUE_KNOCKOUT';
        const numGroups = Math.max(2, Number(tourConfig.numGroups) || 2);
        const groups = isGroupLeague ? splitTeamsIntoGroups(convertedTeams, numGroups) : [];

        const tournament = {
            id: targetTournamentId,
            name: String(tourConfig.name || '').trim(),
            description: String(tourConfig.description || '').trim(),
            bannerUrl: '',
            type: formatChoice,
            format: isGroupLeague ? 'GROUPS_KNOCKOUT' : formatChoice,
            matchFormat: tourConfig.matchFormat || 'T20',
            matchOvers: Math.max(1, Math.min(50, Number(tourConfig.matchOvers) || 20)),
            ballType: tourConfig.ballType || 'TENNIS',
            organizerName: String(tourConfig.organizerName || '').trim(),
            organizerContact: String(tourConfig.organizerContact || '').trim(),
            season: String(tourConfig.season || '').trim(),
            groundName: String(tourConfig.groundName || '').trim(),
            groundLocation: String(tourConfig.groundLocation || '').trim(),
            venue: String(tourConfig.groundLocation || tourConfig.groundName || '').trim(),
            startDate: tourConfig.startDate || null,
            endDate: tourConfig.endDate || null,
            teams: convertedTeams,
            groups,
            fixtures: [],
            currentStage: formatChoice === 'LEAGUE' || formatChoice === 'KNOCKOUT' ? formatChoice : 'GROUP_STAGE',
            isPublic: true,
            ownerUid: currentUid,
            sourceAuctionId: workingAuction.id,
            createdAt: pendingCreatedAt
        };

        await assertUniqueRegisteredTournamentPlayers(tournament, localPlayers);

        let tournamentSyncedOnCloud = false;
        if (currentUid) {
            try {
                tournamentSyncedOnCloud = await syncTournament(tournament);
            } catch (syncErr) {
                if (/already registered in this tournament/i.test(syncErr?.message || '')) {
                    throw syncErr;
                }
                tournamentSyncedOnCloud = false;
            }
        }

        await tournamentsDB.save(
            { ...tournament, isDirty: tournamentSyncedOnCloud ? 0 : 1 },
            tournamentSyncedOnCloud
        );

        const finalizedAuction = {
            ...workingAuction,
            convertedTournamentId: tournament.id,
            convertedAt: Date.now(),
            convertedCloudSynced: Boolean(currentUid && tournamentSyncedOnCloud && allTeamsSyncedOnCloud),
            tournamentId: tournament.id,
            tournamentName: tournament.name,
            pendingConversion: null
        };
        await saveAuction(finalizedAuction);

        if (!currentUid) {
            showToast('Tournament created locally. Sign in to sync to cloud.', 'info');
        } else if (tournamentSyncedOnCloud && allTeamsSyncedOnCloud) {
            showToast('Tournament created and synced to cloud!', 'success');
        } else {
            showToast('Tournament saved locally. Cloud sync will retry when online.', 'warning');
        }

        if (onOpenTournament) {
            onOpenTournament(tournament);
        }
        return tournament;
    };

    const handleReset = () => {
        setResetConfirmOpen(true);
    };

    const confirmResetAuction = async () => {
        setIsResetting(true);
        try {
            await auctionsDB.delete();
            setAuction(null);
            setResetConfirmOpen(false);
        } finally {
            setIsResetting(false);
        }
    };

    if (loading) return <div className="loading">Loading Auction...</div>;

    // Role Selection Hub
    if (!activeRole) {
        return (
            <div className="auction-page">
                {deepLinkError && (
                    <div className="auction-hub-error" style={{ maxWidth: '760px', margin: '0 auto 1rem' }}>
                        {deepLinkError}
                    </div>
                )}
                <AuctionRoleHub
                    localOrganizerAuction={auction}
                    onSelectOrganizer={handleEnterOrganizer}
                    onJoinAuctionAsRole={handleJoinAsRole}
                    onRequireSignIn={onRequireSignIn}
                    onBack={onHome}
                />
            </div>
        );
    }

    // Team Owner View
    if (activeRole === 'owner' && joinedAuction) {
        return (
            <div className="auction-page">
                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                        <button
                            type="button"
                            onClick={handleBackToRoles}
                            className="back-btn"
                            style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '1.2rem', cursor: 'pointer' }}
                            aria-label="Back to auction roles"
                        >
                            ←
                        </button>
                        <h2 style={{ margin: 0 }}>Team Owner Console</h2>
                    </div>
                    <Button variant="secondary" onClick={handleBackToRoles} style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem' }}>
                        Roles
                    </Button>
                </header>
                <AuctionTeamOwner
                    auction={joinedAuction}
                    onAuctionUpdated={setJoinedAuction}
                    onBack={handleBackToRoles}
                />
            </div>
        );
    }

    // Public Viewer View
    if (activeRole === 'viewer' && joinedAuction) {
        return (
            <div className="auction-page">
                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                        <button
                            type="button"
                            onClick={onHome || handleBackToRoles}
                            className="back-btn"
                            style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '1.2rem', cursor: 'pointer' }}
                            aria-label="Back"
                        >
                            ←
                        </button>
                        <h2 style={{ margin: 0 }}>Live Auction Viewer</h2>
                    </div>
                    <Button variant="secondary" onClick={handleBackToRoles} style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem' }}>
                        Roles
                    </Button>
                </header>
                <AuctionPublicViewer auction={joinedAuction} />
            </div>
        );
    }

    // Organizer / Admin Setup & Draft
    if (!auction || auction.status === 'DRAFT') {
        return (
            <div className="auction-page">
                <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', gap: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                        <button onClick={handleBackToRoles} className="back-btn" style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '1.2rem', cursor: 'pointer' }}>←</button>
                        <h2 style={{ margin: 0 }}>Organizer • Auction Setup</h2>
                    </div>
                </header>
                <AuctionSetup
                    initialDraft={auction?.status === 'DRAFT' ? auction : null}
                    onSaveDraft={handleSaveDraft}
                    onDiscardDraft={handleDiscardDraft}
                    onComplete={handleSetupComplete}
                />
            </div>
        );
    }

    // Organizer / Admin Live & Results
    return (
        <div className="auction-page">
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <button onClick={handleBackToRoles} className="back-btn" style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '1.2rem', cursor: 'pointer' }}>←</button>
                    <h2 style={{ margin: 0 }}>
                        {auction.status === 'LIVE' ? 'Live Auction' : 'Auction Results'}
                    </h2>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {auction.status === 'LIVE' && (
                        <Button variant="secondary" onClick={handleReset} style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}>Reset</Button>
                    )}
                    {auction.status === 'RESULTS' && (
                        <Button onClick={onHome}>Done</Button>
                    )}
                </div>
            </header>

            {auction.status === 'LIVE' ? (
                <AuctionLive
                    auction={auction}
                    syncInfo={syncInfo}
                    onUpdate={handleAuctionUpdate}
                    onUndo={handleUndoPlayer}
                    onFinish={(finalAuction = auction) => handleAuctionUpdate({ ...finalAuction, status: 'RESULTS' })}
                />
            ) : (
                <AuctionResults
                    auction={auction}
                    onReset={handleReset}
                    onReAuction={handleReAuction}
                    onUndoLastDecision={handleUndoPlayer}
                    onConvertToTournament={handleConvertToTournament}
                    onOpenConvertedTournament={handleOpenConvertedTournament}
                />
            )}

            <ConfirmDialog
                isOpen={resetConfirmOpen}
                title="Reset Auction"
                message="Are you sure you want to reset the auction? All progress will be lost."
                confirmLabel="Reset Auction"
                variant="destructive"
                isProcessing={isResetting}
                onCancel={() => setResetConfirmOpen(false)}
                onConfirm={confirmResetAuction}
            />
        </div>
    );
};
