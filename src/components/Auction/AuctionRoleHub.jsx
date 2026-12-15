import React, { useEffect, useState } from 'react';
import {
    fetchPublicAuctionRooms,
    findAuctionByRoomCodeOrId,
    normalizeRoomCode
} from '../../utils/auctionRoomService';
import { Button, Card, Input } from '../Common';
import { useBackHandler } from '../../utils/backNavigation';
import './AuctionRoleHub.css';

const RoleShieldIcon = () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
    </svg>
);

const RoleUsersIcon = () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
);

const RoleViewerIcon = () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
);

export const AuctionRoleHub = ({
    localOrganizerAuction = null,
    canOrganize = true,
    onSelectOrganizer,
    onJoinAuctionAsRole,
    onRequireSignIn,
    onBack
}) => {
    const [joinRole, setJoinRole] = useState(null); // 'owner' | 'viewer' | null
    const [roomInput, setRoomInput] = useState('');
    const [joining, setJoining] = useState(false);
    const [joinError, setJoinError] = useState('');
    const [publicRooms, setPublicRooms] = useState([]);
    const [roomsLoading, setRoomsLoading] = useState(false);

    useBackHandler(Boolean(joinRole), () => {
        setJoinRole(null);
        setJoinError('');
        return true;
    });

    useEffect(() => {
        if (!joinRole) return undefined;
        let active = true;
        setRoomsLoading(true);
        fetchPublicAuctionRooms()
            .then((rooms) => {
                if (active) setPublicRooms(rooms);
            })
            .catch(() => {
                if (active) setPublicRooms([]);
            })
            .finally(() => {
                if (active) setRoomsLoading(false);
            });
        return () => { active = false; };
    }, [joinRole]);

    const handleRoleClick = (role) => {
        if (role === 'organizer') {
            if (!canOrganize && onRequireSignIn) {
                onRequireSignIn();
                return;
            }
            onSelectOrganizer();
            return;
        }
        setJoinError('');
        setJoinRole(role);
    };

    const handleJoinByCode = async (e) => {
        e.preventDefault();
        const trimmed = roomInput.trim();
        if (!trimmed) {
            setJoinError('Enter an auction room code or auction ID.');
            return;
        }
        setJoining(true);
        setJoinError('');
        try {
            const found = await findAuctionByRoomCodeOrId(trimmed);
            if (!found) {
                setJoinError(`No auction found for "${normalizeRoomCode(trimmed) || trimmed}". Check the room code and try again.`);
                return;
            }
            onJoinAuctionAsRole(found, joinRole);
        } catch (err) {
            setJoinError(err?.message || 'Unable to join this auction right now.');
        } finally {
            setJoining(false);
        }
    };

    if (joinRole) {
        const isOwner = joinRole === 'owner';
        return (
            <div className="auction-hub-wrap">
                <header className="auction-hub-header">
                    <button
                        type="button"
                        onClick={() => {
                            setJoinRole(null);
                            setJoinError('');
                        }}
                        className="auction-hub-back-btn"
                        aria-label="Back to auction roles"
                    >
                        ←
                    </button>
                    <div>
                        <h2 className="auction-hub-title">
                            {isOwner ? 'Join as Team Owner' : 'Join as Public Viewer'}
                        </h2>
                        <p className="auction-hub-subtitle">
                            {isOwner
                                ? 'Enter the auction room code to claim your team, bid live, and manage your squad.'
                                : 'Watch live bids, current player, countdown, sold prices, and completed squads.'}
                        </p>
                    </div>
                </header>

                <Card className="auction-join-card">
                    <form onSubmit={handleJoinByCode} className="auction-join-form">
                        <Input
                            label="Auction Room Code or ID"
                            placeholder="e.g. A7K9P2"
                            value={roomInput}
                            onChange={(e) => {
                                setRoomInput(e.target.value.toUpperCase());
                                setJoinError('');
                            }}
                        />
                        {joinError && <div className="auction-hub-error">{joinError}</div>}
                        <Button type="submit" disabled={joining} style={{ width: '100%' }}>
                            {joining
                                ? 'Connecting...'
                                : isOwner
                                    ? 'Enter Team Owner Console'
                                    : 'Watch Live Auction'}
                        </Button>
                    </form>
                </Card>

                <Card className="auction-join-card">
                    <div className="auction-rooms-head">
                        <h3 className="auction-rooms-title">
                            {isOwner ? 'Active Auctions' : 'Live & Completed Auctions'}
                        </h3>
                        <button
                            type="button"
                            className="auction-rooms-refresh"
                            onClick={() => {
                                setRoomsLoading(true);
                                fetchPublicAuctionRooms()
                                    .then(setPublicRooms)
                                    .finally(() => setRoomsLoading(false));
                            }}
                        >
                            Refresh
                        </button>
                    </div>

                    {roomsLoading ? (
                        <div className="auction-rooms-empty">Looking for live auctions...</div>
                    ) : publicRooms.length === 0 ? (
                        <div className="auction-rooms-empty">
                            No active auction rooms found yet. Ask the Organizer to share their Room Code or link.
                        </div>
                    ) : (
                        <div className="auction-rooms-list">
                            {publicRooms.map((room) => (
                                <button
                                    key={room.id}
                                    type="button"
                                    className="auction-room-item"
                                    onClick={() => onJoinAuctionAsRole(room, joinRole)}
                                >
                                    <div className="auction-room-item-main">
                                        <div className="auction-room-item-name">
                                            {room.name || 'Player Auction'}
                                        </div>
                                        <div className="auction-room-item-meta">
                                            {room.roomCode ? `Code: ${room.roomCode}` : room.id}
                                            {' • '}
                                            {(room.teams || []).length} Teams
                                            {' • '}
                                            {(room.players || []).length} Players
                                        </div>
                                    </div>
                                    <span className={`auction-room-status ${room.status === 'LIVE' ? 'live' : 'results'}`}>
                                        {room.status === 'LIVE' ? 'LIVE' : 'COMPLETED'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </Card>
            </div>
        );
    }

    return (
        <div className="auction-hub-wrap">
            <header className="auction-hub-header">
                {onBack && (
                    <button
                        type="button"
                        onClick={onBack}
                        className="auction-hub-back-btn"
                        aria-label="Back to home"
                    >
                        ←
                    </button>
                )}
                <div>
                    <h2 className="auction-hub-title">Player Auction</h2>
                    <p className="auction-hub-subtitle">
                        Choose your role to organize, bid for your franchise, or watch live.
                    </p>
                </div>
            </header>

            <Card className="auction-roles-panel">
                <button
                    type="button"
                    className="auction-role-row"
                    onClick={() => handleRoleClick('organizer')}
                >
                    <div className="auction-role-icon organizer">
                        <RoleShieldIcon />
                    </div>
                    <div className="auction-role-body">
                        <div className="auction-role-title-row">
                            <span className="auction-role-title">Organizer / Admin</span>
                            {localOrganizerAuction && (
                                <span className="auction-role-badge">
                                    {localOrganizerAuction.status === 'DRAFT'
                                        ? 'Draft Ready'
                                        : localOrganizerAuction.status === 'LIVE'
                                            ? 'Live Session'
                                            : 'Results Ready'}
                                </span>
                            )}
                        </div>
                        <p className="auction-role-desc">
                            Create auctions, register players, configure teams and budgets, start bidding, mark players unsold, and control the auction.
                        </p>
                    </div>
                    <span className="auction-role-chevron" aria-hidden="true">›</span>
                </button>

                <div className="auction-role-divider" />

                <button
                    type="button"
                    className="auction-role-row"
                    onClick={() => handleRoleClick('owner')}
                >
                    <div className="auction-role-icon owner">
                        <RoleUsersIcon />
                    </div>
                    <div className="auction-role-body">
                        <div className="auction-role-title-row">
                            <span className="auction-role-title">Team Owner</span>
                        </div>
                        <p className="auction-role-desc">
                            View the available purse, bid on players, inspect other bids, and manage the team&apos;s purchased squad.
                        </p>
                    </div>
                    <span className="auction-role-chevron" aria-hidden="true">›</span>
                </button>

                <div className="auction-role-divider" />

                <button
                    type="button"
                    className="auction-role-row"
                    onClick={() => handleRoleClick('viewer')}
                >
                    <div className="auction-role-icon viewer">
                        <RoleViewerIcon />
                    </div>
                    <div className="auction-role-body">
                        <div className="auction-role-title-row">
                            <span className="auction-role-title">Public Viewer</span>
                        </div>
                        <p className="auction-role-desc">
                            Watch live bids, the current player, the countdown, sold prices, teams, and completed squads without bidding.
                        </p>
                    </div>
                    <span className="auction-role-chevron" aria-hidden="true">›</span>
                </button>
            </Card>
        </div>
    );
};
