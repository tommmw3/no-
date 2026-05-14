import React, { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import Button from "@/components/common/Button";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";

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

interface LichessMove {
    uci: string;
    san: string;
    white: number;
    draws: number;
    black: number;
    averageRating: number;
}

interface LichessData {
    white: number;
    draws: number;
    black: number;
    moves: LichessMove[];
}

interface DatabasePanelProps {
    onLoadPgn: (pgn: string) => void;
}

const LIMIT = 30;

function WinBar({ white, draws, black }: { white: number; draws: number; black: number }) {
    const total = white + draws + black;
    if (total === 0) return null;
    const wp = Math.round((white / total) * 100);
    const dp = Math.round((draws / total) * 100);
    const bp = 100 - wp - dp;

    return <div className={styles.winBar}>
        <div className={styles.winSegW} style={{ width: `${wp}%` }}>
            {wp >= 10 && <span>{wp}%</span>}
        </div>
        <div className={styles.winSegD} style={{ width: `${dp}%` }}>
            {dp >= 10 && <span>{dp}%</span>}
        </div>
        <div className={styles.winSegB} style={{ width: `${bp}%` }}>
            {bp >= 10 && <span>{bp}%</span>}
        </div>
    </div>;
}

function DatabasePanel({ onLoadPgn }: DatabasePanelProps) {
    const { currentStateTreeNode } = useAnalysisBoardStore(
        useShallow(state => ({ currentStateTreeNode: state.currentStateTreeNode }))
    );

    const [lichessData, setLichessData] = useState<LichessData | null>(null);
    const [lichessLoading, setLichessLoading] = useState(false);
    const lichessFetchId = useRef(0);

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
        const fetchId = ++lichessFetchId.current;
        setLichessLoading(true);
        setLichessData(null);

        const params = new URLSearchParams({
            fen: currentFen,
            variant: "standard",
            topGames: "0",
            recentGames: "0",
            speeds: "bullet,blitz,rapid,classical",
            ratings: "2000,2200,2500"
        });

        fetch(`https://explorer.lichess.ovh/lichess?${params}`)
            .then(r => r.json())
            .then((data: LichessData) => {
                if (fetchId !== lichessFetchId.current) return;
                setLichessData(data);
            })
            .catch(() => {
                if (fetchId === lichessFetchId.current) setLichessData(null);
            })
            .finally(() => {
                if (fetchId === lichessFetchId.current) setLichessLoading(false);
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

        const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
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
    const lichessTotal = lichessData ? lichessData.white + lichessData.draws + lichessData.black : 0;

    return <div className={styles.wrapper}>

        <div className={styles.sectionHeader}>
            <span className={styles.sectionIcon}>♜</span>
            Lichess Opening Explorer
        </div>

        <div className={styles.lichessPanel}>
            {lichessLoading && (
                <div className={styles.lichessLoading}>Loading…</div>
            )}

            {!lichessLoading && lichessData && (
                <>
                    <div className={styles.lichessSummary}>
                        <WinBar
                            white={lichessData.white}
                            draws={lichessData.draws}
                            black={lichessData.black}
                        />
                        <span className={styles.lichessTotal}>
                            {lichessTotal.toLocaleString()} games
                        </span>
                    </div>

                    {lichessData.moves.length > 0 ? (
                        <div className={styles.lichessMoves}>
                            <div className={styles.lichessMovesHeader}>
                                <span>Move</span>
                                <span>Games</span>
                                <span>W / D / B</span>
                            </div>
                            {lichessData.moves.slice(0, 8).map(move => {
                                const t = move.white + move.draws + move.black;
                                return <div key={move.uci} className={styles.lichessMoveRow}>
                                    <span className={styles.lichessMoveSan}>{move.san}</span>
                                    <span className={styles.lichessMoveGames}>
                                        {t.toLocaleString()}
                                    </span>
                                    <div className={styles.lichessMoveBar}>
                                        <WinBar white={move.white} draws={move.draws} black={move.black}/>
                                    </div>
                                </div>;
                            })}
                        </div>
                    ) : (
                        <div className={styles.lichessEmpty}>No games found for this position.</div>
                    )}
                </>
            )}

            {!lichessLoading && !lichessData && (
                <div className={styles.lichessEmpty}>Could not load Lichess data.</div>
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
