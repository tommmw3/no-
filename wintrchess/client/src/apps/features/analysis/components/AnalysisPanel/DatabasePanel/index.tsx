import React, { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import Button from "@/components/common/Button";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";
import { parseFen } from "shared/lib/utils/chess";

import * as styles from "./DatabasePanel.module.css";

import iconAdd from "@assets/img/interface/add.svg";
import iconInterfaceDelete from "@assets/img/interface/delete.svg";

interface Database {
    _id: string;
    name: string;
    gameCount: number;
    uploadedAt: string;
}

interface Game {
    _id: string;
    index: number;
    white: string;
    black: string;
    event: string;
    date: string;
    result: string;
}

interface ChessDbMove {
    uci: string;
    san: string;
    score: number;
    rank: number;
    note: string;
    winrate: string;
}

interface ChessDbData {
    status: string;
    moves: ChessDbMove[];
    ply: number;
}

interface DatabasePanelProps {
    onLoadPgn: (pgn: string) => void;
}

const LIMIT = 30;

function WinRateBar({ winrate, isWhiteToMove }: { winrate: number; isWhiteToMove: boolean }) {
    const clamped = Math.max(0, Math.min(100, winrate));
    const whiteWin = isWhiteToMove ? clamped : (100 - clamped);
    const blackWin = 100 - whiteWin;

    return <div className={styles.winBar}>
        <div className={styles.winSegW} style={{ width: `${whiteWin}%` }}>
            {whiteWin >= 12 && <span>{Math.round(whiteWin)}%</span>}
        </div>
        <div className={styles.winSegB} style={{ width: `${blackWin}%` }}>
            {blackWin >= 12 && <span>{Math.round(blackWin)}%</span>}
        </div>
    </div>;
}

function DatabasePanel({ onLoadPgn }: DatabasePanelProps) {
    const { currentStateTreeNode } = useAnalysisBoardStore(
        useShallow(state => ({ currentStateTreeNode: state.currentStateTreeNode }))
    );

    const [explorerData, setExplorerData] = useState<ChessDbData | null>(null);
    const [explorerLoading, setExplorerLoading] = useState(false);
    const explorerFetchId = useRef(0);

    const [databases, setDatabases] = useState<Database[]>([]);
    const [selectedDb, setSelectedDb] = useState<Database | null>(null);
    const [games, setGames] = useState<Game[]>([]);
    const [total, setTotal] = useState(0);
    const [skip, setSkip] = useState(0);
    const [search, setSearch] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<string | null>(null);
    const [loadingGames, setLoadingGames] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const currentFen = currentStateTreeNode?.state.fen;

    useEffect(() => {
        if (!currentFen) return;
        const fetchId = ++explorerFetchId.current;
        setExplorerLoading(true);
        setExplorerData(null);

        const params = new URLSearchParams({ fen: currentFen });

        fetch(`/api/lichess/explorer?${params}`)
            .then(r => r.json())
            .then((data: ChessDbData) => {
                if (fetchId !== explorerFetchId.current) return;
                setExplorerData(data);
            })
            .catch(() => {
                if (fetchId === explorerFetchId.current) setExplorerData(null);
            })
            .finally(() => {
                if (fetchId === explorerFetchId.current) setExplorerLoading(false);
            });
    }, [currentFen]);

    useEffect(() => {
        fetchDatabases();
    }, []);

    useEffect(() => {
        if (selectedDb) {
            setSkip(0);
            fetchGames(selectedDb._id, 0, search);
        }
    }, [selectedDb, search]);

    async function fetchDatabases() {
        try {
            const res = await fetch("/api/database/list");
            const data = await res.json();
            const dbs: Database[] = data.databases || [];
            setDatabases(dbs);
            if (dbs.length > 0 && !selectedDb) {
                setSelectedDb(dbs[0]);
            }
        } catch {}
    }

    async function fetchGames(dbId: string, skipVal: number, searchVal: string) {
        setLoadingGames(true);
        try {
            const params = new URLSearchParams({
                skip: String(skipVal),
                limit: String(LIMIT),
                search: searchVal
            });
            const res = await fetch(`/api/database/${dbId}/games?${params}`);
            const data = await res.json();
            setGames(data.games || []);
            setTotal(data.total || 0);
        } catch {} finally {
            setLoadingGames(false);
        }
    }

    function onSearchSubmit(e: React.FormEvent) {
        e.preventDefault();
        setSearch(searchInput);
        setSkip(0);
    }

    function onPageChange(newSkip: number) {
        if (!selectedDb) return;
        setSkip(newSkip);
        fetchGames(selectedDb._id, newSkip, search);
    }

    async function loadGame(game: Game) {
        if (!selectedDb) return;
        try {
            const res = await fetch(`/api/database/${selectedDb._id}/game/${game.index}`);
            const data = await res.json();
            if (data.pgn) {
                onLoadPgn(data.pgn);
            }
        } catch {}
    }

    async function deleteDatabase(db: Database, e: React.MouseEvent) {
        e.stopPropagation();
        if (!confirm(`Delete database "${db.name}"?`)) return;
        try {
            await fetch(`/api/database/${db._id}`, { method: "DELETE" });
            const remaining = databases.filter(d => d._id !== db._id);
            setDatabases(remaining);
            if (selectedDb?._id === db._id) {
                setSelectedDb(remaining[0] || null);
                setGames([]);
                setTotal(0);
            }
        } catch {}
    }

    async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        const supported = ["pgn", "pgn.gz", "gz", "zip", "cbv"];
        if (!supported.some(s => file.name.toLowerCase().endsWith(s))) {
            alert("Accepted formats: .pgn, .pgn.gz, .zip, .cbv");
            return;
        }

        setUploading(true);
        setUploadProgress("Uploading…");

        try {
            const res = await fetch("/api/database/upload", {
                method: "POST",
                headers: {
                    "Content-Type": "application/octet-stream",
                    "X-Filename": file.name,
                    "X-Dbname": file.name.replace(/\.(pgn|gz|zip|cbv)$/i, "").replace(/\.pgn$/i, "")
                },
                body: file
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                setUploadProgress(errData.error || "Upload failed. Please try again.");
                return;
            }

            const data = await res.json();
            setUploadProgress(`Imported ${data.gameCount.toLocaleString()} game${data.gameCount !== 1 ? "s" : ""}.`);
            await fetchDatabases();
            setTimeout(() => setUploadProgress(null), 4000);
        } catch {
            setUploadProgress("Upload failed. Please try again.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    const pages = Math.ceil(total / LIMIT);
    const currentPage = Math.floor(skip / LIMIT);

    const isWhiteToMove = currentFen
        ? parseFen(currentFen).turnColour === "white"
        : true;

    const topMoves = explorerData?.status === "ok"
        ? explorerData.moves.slice(0, 8)
        : [];

    return <div className={styles.wrapper}>

        <div className={styles.sectionHeader}>
            <span className={styles.sectionIcon}>♜</span>
            Opening Explorer
        </div>

        <div className={styles.lichessPanel}>
            {explorerLoading && (
                <div className={styles.lichessLoading}>Loading…</div>
            )}

            {!explorerLoading && topMoves.length > 0 && (
                <div className={styles.lichessMoves}>
                    <div className={styles.lichessMovesHeader}>
                        <span>Move</span>
                        <span>Score</span>
                        <span>Win %</span>
                    </div>
                    {topMoves.map(move => (
                        <div key={move.uci} className={styles.lichessMoveRow}>
                            <span className={styles.lichessMoveSan}>{move.san}</span>
                            <span className={styles.lichessMoveScore}
                                style={{ color: move.score >= 0 ? "#5fa85a" : "#c05050" }}
                            >
                                {move.score > 0 ? "+" : ""}{(move.score / 100).toFixed(2)}
                            </span>
                            <div className={styles.lichessMoveBar}>
                                <WinRateBar
                                    winrate={parseFloat(move.winrate)}
                                    isWhiteToMove={isWhiteToMove}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {!explorerLoading && explorerData?.status === "ok" && topMoves.length === 0 && (
                <div className={styles.lichessEmpty}>No opening data for this position.</div>
            )}

            {!explorerLoading && (!explorerData || explorerData.status !== "ok") && (
                <div className={styles.lichessEmpty}>
                    {explorerData ? "No data available." : "Could not load opening data."}
                </div>
            )}
        </div>

        <div className={styles.sectionHeader}>
            <span className={styles.sectionIcon}>🗄</span>
            My Databases
        </div>

        <div className={styles.topBar}>
            <select
                className={styles.dbSelect}
                value={selectedDb?._id || ""}
                onChange={e => {
                    const db = databases.find(d => d._id === e.target.value);
                    if (db) setSelectedDb(db);
                }}
            >
                {databases.length === 0
                    ? <option value="">No databases</option>
                    : databases.map(db => (
                        <option key={db._id} value={db._id}>
                            {db.name} ({db.gameCount.toLocaleString()})
                        </option>
                    ))
                }
            </select>

            <Button
                icon={iconAdd}
                iconSize="14px"
                className={styles.importBtn}
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
            >
                {uploading ? "…" : "Import"}
            </Button>

            {selectedDb && (
                <Button
                    icon={iconInterfaceDelete}
                    iconSize="14px"
                    className={styles.deleteBtn}
                    onClick={e => selectedDb && deleteDatabase(selectedDb, e)}
                />
            )}
        </div>

        <input
            ref={fileInputRef}
            type="file"
            accept=".pgn,.gz,.zip,.cbv"
            style={{ display: "none" }}
            onChange={onFileSelected}
        />

        {uploadProgress && (
            <div className={styles.uploadProgress}>{uploadProgress}</div>
        )}

        {selectedDb && <>
            <form className={styles.searchBar} onSubmit={onSearchSubmit}>
                <input
                    className={styles.searchInput}
                    type="text"
                    placeholder="Search player or event…"
                    value={searchInput}
                    onChange={e => setSearchInput(e.target.value)}
                />
                <button type="submit" className={styles.searchBtn}>Go</button>
                {search && (
                    <button
                        type="button"
                        className={styles.clearBtn}
                        onClick={() => { setSearchInput(""); setSearch(""); }}
                    >
                        ✕
                    </button>
                )}
            </form>

            <div className={styles.gamesHeader}>
                <span>
                    {total.toLocaleString()} game{total !== 1 ? "s" : ""}
                    {search ? ` for "${search}"` : ""}
                </span>
                {pages > 1 && (
                    <div className={styles.pagination}>
                        <button
                            className={styles.pageBtn}
                            disabled={currentPage === 0}
                            onClick={() => onPageChange(Math.max(0, skip - LIMIT))}
                        >‹</button>
                        <span>{currentPage + 1}/{pages}</span>
                        <button
                            className={styles.pageBtn}
                            disabled={currentPage >= pages - 1}
                            onClick={() => onPageChange(skip + LIMIT)}
                        >›</button>
                    </div>
                )}
            </div>

            {loadingGames
                ? <div className={styles.empty}>Loading…</div>
                : <div className={styles.gamesList}>
                    {games.map(game => (
                        <div
                            key={game._id}
                            className={styles.gameRow}
                            onClick={() => loadGame(game)}
                        >
                            <span className={styles.gamePlayers}>
                                {game.white} vs {game.black}
                            </span>
                            <span className={styles.gameMeta}>
                                {game.event} · {game.date} · {game.result}
                            </span>
                        </div>
                    ))}
                    {games.length === 0 && (
                        <div className={styles.empty}>No games found.</div>
                    )}
                </div>
            }
        </>}

        {!selectedDb && !uploading && (
            <div className={styles.empty}>
                No databases yet. Click Import to upload a PGN, ZIP, or CBV file.
            </div>
        )}
    </div>;
}

export default DatabasePanel;
