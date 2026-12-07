import React, { useState, useEffect } from 'react';
import { auctionsDB } from '../utils/db';
import { Button, Card, ConfirmDialog } from '../components/Common';
import { useToast } from '../components/Feedback';
import { AuctionSetup } from '../components/Auction/AuctionSetup';
import { AuctionLive } from '../components/Auction/AuctionLive';
import { AuctionResults } from '../components/Auction/AuctionResults';

export const Auction = ({ onHome }) => {
    const [auction, setAuction] = useState(null);
    const [loading, setLoading] = useState(true);
    const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const { showToast } = useToast();

    useEffect(() => {
        const loadAuction = async () => {
            const saved = await auctionsDB.get();
            if (saved) {
                setAuction(saved);
            }
            setLoading(false);
        };
        loadAuction();
    }, []);

    const saveAuction = async (newAuction) => {
        setAuction(newAuction);
        await auctionsDB.save(newAuction);
    };

    const handleSetupComplete = async (setupData) => {
        const { generateId } = await import('../utils/utils');
        const { playersDB } = await import('../utils/db');

        const auctionPlayers = [];
        for (const name of setupData.players) {
            const id = generateId();
            const playerRecord = {
                id,
                name: name.trim(),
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
                name: name.trim(),
                status: 'UNSOLD',
                bid: 0,
                soldTo: null
            });
        }

        const newAuction = {
            id: 'current-auction',
            status: 'LIVE',
            teams: setupData.teams.map(name => ({
                id: generateId(), // Added unique ID for auction teams too
                name,
                purse: setupData.budget,
                players: []
            })),
            players: auctionPlayers,
            currentPlayerIndex: 0,
            config: {
                basePrice: setupData.basePrice || 0,
                startingBudget: setupData.budget
            },
            history: []
        };
        saveAuction(newAuction);
    };

    const handleAuctionUpdate = (updatedAuction) => {
        saveAuction(updatedAuction);
    };

    const handleUndoPlayer = () => {
        if (!auction.history || auction.history.length === 0) return;

        const newHistory = [...auction.history];
        const lastState = newHistory.pop();

        saveAuction({
            ...lastState,
            history: newHistory
        });
    };

    const handleReAuction = () => {
        const unsoldPlayers = auction.players.filter(p => p.status === 'UNSOLD');
        if (unsoldPlayers.length === 0) {
            showToast("No unsold players to re-auction!", 'info');
            return;
        }

        const resetUnsoldPlayers = unsoldPlayers.map(p => ({
            ...p,
            status: 'UNSOLD',
            bid: 0,
            soldTo: null
        }));

        saveAuction({
            ...auction,
            status: 'LIVE',
            players: resetUnsoldPlayers,
            currentPlayerIndex: 0,
            history: [] // Clear history for the new round or keep it? Let's clear for simplicity.
        });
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

    if (!auction) {
        return (
            <div className="auction-page">
                <header style={{ display: 'flex', alignItems: 'center', marginBottom: '1.5rem', gap: '1rem' }}>
                    <button onClick={onHome} className="back-btn" style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '1.2rem', cursor: 'pointer' }}>←</button>
                    <h2 style={{ margin: 0 }}>Auction Setup</h2>
                </header>
                <AuctionSetup onComplete={handleSetupComplete} />
            </div>
        );
    }

    return (
        <div className="auction-page">
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    {auction.status === 'RESULTS' && (
                        <button onClick={onHome} className="back-btn" style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '1.2rem', cursor: 'pointer' }}>←</button>
                    )}
                    <h2 style={{ margin: 0 }}>
                        {auction.status === 'LIVE' ? 'Live Auction' : 'Auction Results'}
                    </h2>
                </div>
                {auction.status === 'LIVE' && (
                    <Button variant="secondary" onClick={handleReset} style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}>Reset</Button>
                )}
                {auction.status === 'RESULTS' && (
                    <Button onClick={onHome}>Done</Button>
                )}
            </header>

            {auction.status === 'LIVE' ? (
                <AuctionLive
                    auction={auction}
                    onUpdate={handleAuctionUpdate}
                    onUndo={handleUndoPlayer}
                    onFinish={() => handleAuctionUpdate({ ...auction, status: 'RESULTS' })}
                />
            ) : (
                <AuctionResults
                    auction={auction}
                    onReset={handleReset}
                    onReAuction={handleReAuction}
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
