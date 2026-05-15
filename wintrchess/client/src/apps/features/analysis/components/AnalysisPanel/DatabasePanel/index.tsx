import React, { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import Button from "@/components/common/Button";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";
import { addChildMove } from "shared/types/game/position/StateTreeNode";
import { parseFen } from "shared/lib/utils/chess";
import PieceColour from "shared/constants/PieceColour";
import playBoardSound from "@/lib/boardSounds";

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

type ExplorerTab = "explorer" | "masters" | "players";

const LIMIT = 30;

function WinBar2({ winrate, isWhiteToMove }: { winrate: number; isWhiteToMove: boolean }) {
    const clamped = Math.max(0, Math.min(100, winrate));
    const whiteWin = isWhiteToMove ? clamped : (100 - clamped);
    const blackWin = 100 - whiteWin;

    return <div className={styles.winBar}>
        <div className={styles.winSegW} style={{ width: `${whiteWin}%` }}>
            {whiteWin >= 14 && <span>{Math.round(whiteWin)}%</span>}
        </div>
        <div className={styles.winSegB} style={{ width: `${blackWin}%` }}>
            {blackWin >= 14 && <span>{Math.round(blackWin)}%</span>}
        </div>
    </div>;
}

function qualityBadge(rank: number, score: number) {
    if (rank >= 2) return { text: "!", color: "#5fa85a" };
    if (rank === 1 || score > -20) return { text: "?!", color: "#c8a040" };
    return { text: "?", color: "#c05050" };
}

function DatabasePanel({ onLoadPgn }: DatabasePanelProps) {
    const {
        currentStateTreeNode,
        setCurrentStateTreeNode,
        dispatchCurrentNodeUpdate
    } = useAnalysisBoardStore(useShallow(state => ({
        currentStateTreeNode: state.currentStateTreeNode,
        setCurrentStateTreeNode: state.setCurrentStateTreeNode,
        dispatchCurrentNodeUpdate: state.dispatchCurrentNodeUpdate
    })));

    const [explorerTab, setExplorerTab] = useState<ExplorerTab>("explorer");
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
    const [playerInput, setPlayerInput] = useState("");
    const [playerSearch, setPlayerSearch] = useState("");
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<string | null>(null);
    const [loadingGames, setLoadingGames] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const currentFen = currentStateTreeNode?.state.fen;
    const isWhiteToMove = currentFen
        ? parseFen(currentFen).turnColour === PieceColour.WHITE
        : true;

    useEffect(() => {
        if (!currentFen || explorerTab === "players") return;
        const fetchId = ++explorerFetchId.current;
        setExplorerLoading(true);
        setExplorerData(null);

        fetch(`/api/lichess/explorer?${new URLSearchParams({ fen: currentFen })}`)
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
    }, [currentFen, explorerTab]);

    useEffect(() => {
        fetchDatabases();
    }, []);

    useEffect(() => {
        if (explorerTab === "players" && selectedDb) {
            setSkip(0);
            fetchGames(selectedDb._id, 0, playerSearch || search);
        }
    }, [selectedDb, playerSearch, explorerTab]);

    async function fetchDatabases() {
        try {
            const res = await fetch("/api/database/list");
            const data = await res.json();
            const dbs: Database[] = data.databases || [];
            setDatabases(dbs);
            if (dbs.length > 0 && !selectedDb) setSelectedDb(dbs[0]);
        } catch {}
    }

    async function fetchGames(dbId: string, skipVal: number, searchVal: string) {
        setLoadingGames(true);
        try {
            const params = new URLSearchParams({
                skip: String(skipVal), limit: String(LIMIT), search: searchVal
            });
            const res = await fetch(`/api/database/${dbId}/games?${params}`);
            const data = await res.json();
            setGames(data.games || []);
            setTotal(data.total || 0);
        } catch {} finally {
            setLoadingGames(false);
        }
    }

    function playMove(san: string) {
        try {
            const newNode = addChildMove(currentStateTreeNode, san);
            setCurrentStateTreeNode(newNode);
            dispatchCurrentNodeUpdate();
            playBoardSound(newNode);
        } catch {}
    }

    async function loadGame(game: Game) {
        if (!selectedDb) return;
        try {
            const res = await fetch(`/api/database/${selectedDb._id}/game/${game.index}`);
            const data = await res.json();
            if (data.pgn) onLoadPgn(data.pgn);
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
                setUploadProgress(errData.error || "Upload failed.");
                return;
            }
            const data = await res.json();
            setUploadProgress(`Imported ${data.gameCount.toLocaleString()} games.`);
            await fetchDatabases();
            setTimeout(() => setUploadProgress(null), 4000);
        } catch {
            setUploadProgress("Upload failed.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    function onPageChange(newSkip: number) {
        if (!selectedDb) return;
        setSkip(newSkip);
        fetchGames(selectedDb._id, newSkip, playerSearch || search);
    }

    const pages = Math.ceil(total / LIMIT);
    const currentPage = Math.floor(skip / LIMIT);

    const allMoves = explorerData?.status === "ok" ? explorerData.moves : [];
    const displayMoves = explorerTab === "masters"
        ? allMoves.filter(m => m.rank >= 2)
        : allMoves;

    const totalGamesProxy = displayMoves.length;

    return <div className={styles.wrapper}>
        <div className={styles.explorerTabBar}>
            <button
                className={`${styles.explorerTab} ${explorerTab === "explorer" ? styles.explorerTabActive : ""}`}
                onClick={() => setExplorerTab("explorer")}
            >Explorer</button>
            <button
                className={`${styles.explorerTab} ${explorerTab === "masters" ? styles.explorerTabActive : ""}`}
                onClick={() => setExplorerTab("masters")}
            >Masters</button>
            <button
                className={`${styles.explorerTab} ${explorerTab === "players" ? styles.explorerTabActive : ""}`}
                onClick={() => setExplorerTab("players")}
            >Players</button>
        </div>

        {explorerTab !== "players" && (
            <div className={styles.lichessPanel}>
                {explorerLoading && (
                    <div className={styles.lichessLoading}>Loading…</div>
                )}

                {!explorerLoading && displayMoves.length > 0 && (<>
                    <div className={styles.moveTableHead}>
                        <span className={styles.colMove}>Move</span>
                        <span className={styles.colGames}>Score</span>
                        <span className={styles.colBar}>Win %</span>
                        <span className={styles.colQuality}>Qual</span>
                    </div>

                    <div className={styles.moveTableBody}>
                        {displayMoves.map(move => {
                            const badge = qualityBadge(move.rank, move.score);
                            return <div
                                key={move.uci}
                                className={styles.moveRow}
                                onClick={() => playMove(move.san)}
                                title={`Click to play ${move.san} on the board`}
                            >
                                <span className={styles.colMove}>
                                    <span className={styles.moveSan}>{move.san}</span>
                                </span>
                                <span className={styles.colGames}>
                                    <span className={styles.moveScore}
                                        style={{ color: move.score >= 0 ? "#5fa85a" : "#c05050" }}
                                    >
                                        {move.score > 0 ? "+" : ""}{(move.score / 100).toFixed(2)}
                                    </span>
                                </span>
                                <div className={styles.colBar}>
                                    <WinBar2
                                        winrate={parseFloat(move.winrate)}
                                        isWhiteToMove={isWhiteToMove}
                                    />
                                </div>
                                <span className={styles.colQuality}
                                    style={{ color: badge.color, fontWeight: 700 }}
                                >
                                    {badge.text}
                                </span>
                            </div>;
                        })}
                    </div>

                    <div className={styles.moveTableFoot}>
                        <span className={styles.colMove} style={{ color: "#888", fontWeight: 600 }}>Σ</span>
                        <span className={styles.colGames} style={{ color: "#888", fontSize: "0.72rem" }}>
                            {displayMoves.length} moves
                        </span>
                        <div className={styles.colBar}>
                            {displayMoves.length > 0 && (
                                <WinBar2
                                    winrate={
                                        displayMoves.reduce((s, m) => s + parseFloat(m.winrate), 0) / displayMoves.length
                                    }
                                    isWhiteToMove={isWhiteToMove}
                                />
                            )}
                        </div>
                        <span className={styles.colQuality}></span>
                    </div>

                    <div className={styles.explorerHint}>
                        Click any move to play it on the board
                    </div>
                </>)}

                {!explorerLoading && explorerData?.status === "ok" && displayMoves.length === 0 && (
                    <div className={styles.lichessEmpty}>
                        {explorerTab === "masters"
                            ? "No top-rated moves found for this position."
                            : "No opening data for this position."
                        }
                    </div>
                )}

                {!explorerLoading && !explorerData && (
                    <div className={styles.lichessEmpty}>Could not load opening data.</div>
                )}
            </div>
        )}

        {explorerTab === "players" && (
            <div className={styles.playersPanel}>
                <div className={styles.sectionHeader}>
                    <span className={styles.sectionIcon}>🔍</span>
                    Search by Player
                </div>

                <form
                    className={styles.playerSearchBar}
                    onSubmit={e => { e.preventDefault(); setPlayerSearch(playerInput); setSkip(0); }}
                >
                    <input
                        className={styles.searchInput}
                        type="text"
                        placeholder="Enter player name…"
                        value={playerInput}
                        onChange={e => setPlayerInput(e.target.value)}
                    />
                    <button type="submit" className={styles.searchBtn}>Search</button>
                    {playerSearch && (
                        <button
                            type="button"
                            className={styles.clearBtn}
                            onClick={() => { setPlayerInput(""); setPlayerSearch(""); }}
                        >✕</button>
                    )}
                </form>

                <div className={styles.sectionHeader} style={{ marginTop: 4 }}>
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
                    >{uploading ? "…" : "Import"}</Button>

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
                    <div className={styles.gamesHeader}>
                        <span>
                            {total.toLocaleString()} game{total !== 1 ? "s" : ""}
                            {playerSearch ? ` matching "${playerSearch}"` : ""}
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
                                    <div className={styles.gameRowTop}>
                                        <span className={styles.gamePlayers}>
                                            {game.white}
                                        </span>
                                        <span className={styles.gameResult}>{game.result}</span>
                                        <span className={styles.gamePlayers}>
                                            {game.black}
                                        </span>
                                    </div>
                                    <span className={styles.gameMeta}>
                                        {game.event} · {game.date}
                                    </span>
                                </div>
                            ))}
                            {games.length === 0 && (
                                <div className={styles.empty}>
                                    {playerSearch
                                        ? `No games found for player "${playerSearch}".`
                                        : "No games found."
                                    }
                                </div>
                            )}
                        </div>
                    }
                </>}

                {!selectedDb && !uploading && (
                    <div className={styles.empty}>
                        No databases yet. Click Import to upload a PGN, ZIP, or CBV file.
                    </div>
                )}
            </div>
        )}
    </div>;
}

export default DatabasePanel;
