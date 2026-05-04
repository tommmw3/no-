import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import Button from "@/components/common/Button";

import * as styles from "./DatabaseDialog.module.css";

import iconInterfaceClose from "@assets/img/interface/close.svg";
import iconInterfaceDelete from "@assets/img/interface/delete.svg";
import iconAdd from "@assets/img/interface/add.svg";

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

interface DatabaseDialogProps {
    onClose: () => void;
    onLoadPgn: (pgn: string) => void;
}

function DatabaseDialog({ onClose, onLoadPgn }: DatabaseDialogProps) {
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
    const LIMIT = 50;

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
            setDatabases(data.databases || []);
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
                onClose();
            }
        } catch {}
    }

    async function deleteDatabase(db: Database, e: React.MouseEvent) {
        e.stopPropagation();
        if (!confirm(`Delete database "${db.name}"?`)) return;
        try {
            await fetch(`/api/database/${db._id}`, { method: "DELETE" });
            setDatabases(prev => prev.filter(d => d._id !== db._id));
            if (selectedDb?._id === db._id) {
                setSelectedDb(null);
                setGames([]);
            }
        } catch {}
    }

    async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        const nameLower = file.name.toLowerCase();
        const accepted = nameLower.endsWith(".pgn")
            || nameLower.endsWith(".gz")
            || nameLower.endsWith(".zip")
            || nameLower.endsWith(".cbv");

        if (!accepted) {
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
                    "X-Dbname": file.name
                        .replace(/\.(pgn\.gz|pgn|gz|zip|cbv)$/i, "")
                },
                body: file
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                setUploadProgress(errData.error || "Upload failed. Please try again.");
                return;
            }

            const data = await res.json();
            setUploadProgress(`Imported ${data.gameCount.toLocaleString()} games.`);
            await fetchDatabases();

            setTimeout(() => setUploadProgress(null), 3000);
        } catch {
            setUploadProgress("Upload failed. Please try again.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    const pages = Math.ceil(total / LIMIT);
    const currentPage = Math.floor(skip / LIMIT);

    return <div className={styles.overlay} onClick={onClose}>
        <div className={styles.dialog} onClick={e => e.stopPropagation()}>
            <div className={styles.header}>
                <span className={styles.title}>Database Browser</span>
                <Button
                    icon={iconInterfaceClose}
                    iconSize="22px"
                    className={styles.closeBtn}
                    onClick={onClose}
                />
            </div>

            <div className={styles.body}>
                <div className={styles.sidebar}>
                    <div className={styles.sidebarHeader}>
                        <span>Databases</span>
                        <Button
                            icon={iconAdd}
                            iconSize="16px"
                            className={styles.uploadBtn}
                            disabled={uploading}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {uploading ? "Uploading…" : "Import"}
                        </Button>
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

                    {databases.length === 0 && !uploading && (
                        <div className={styles.empty}>
                            No databases yet. Import a PGN, ZIP, or CBV file.
                        </div>
                    )}

                    {databases.map(db => (
                        <div
                            key={db._id}
                            className={`${styles.dbItem} ${selectedDb?._id === db._id ? styles.dbItemActive : ""}`}
                            onClick={() => setSelectedDb(db)}
                        >
                            <div className={styles.dbInfo}>
                                <span className={styles.dbName}>{db.name}</span>
                                <span className={styles.dbMeta}>
                                    {db.gameCount.toLocaleString()} games
                                </span>
                            </div>
                            <Button
                                icon={iconInterfaceDelete}
                                iconSize="14px"
                                className={styles.deleteBtn}
                                onClick={e => deleteDatabase(db, e)}
                            />
                        </div>
                    ))}
                </div>

                <div className={styles.main}>
                    {!selectedDb ? (
                        <div className={styles.empty}>Select a database to browse games.</div>
                    ) : (
                        <>
                            <form className={styles.searchBar} onSubmit={onSearchSubmit}>
                                <input
                                    className={styles.searchInput}
                                    type="text"
                                    placeholder="Search by player or event…"
                                    value={searchInput}
                                    onChange={e => setSearchInput(e.target.value)}
                                />
                                <button type="submit" className={styles.searchBtn}>Search</button>
                                {search && (
                                    <button
                                        type="button"
                                        className={styles.clearBtn}
                                        onClick={() => { setSearchInput(""); setSearch(""); }}
                                    >
                                        Clear
                                    </button>
                                )}
                            </form>

                            <div className={styles.gamesHeader}>
                                <span>{total.toLocaleString()} games{search ? ` matching "${search}"` : ""}</span>
                                {pages > 1 && (
                                    <div className={styles.pagination}>
                                        <button
                                            className={styles.pageBtn}
                                            disabled={currentPage === 0}
                                            onClick={() => onPageChange(Math.max(0, skip - LIMIT))}
                                        >
                                            ‹
                                        </button>
                                        <span>{currentPage + 1} / {pages}</span>
                                        <button
                                            className={styles.pageBtn}
                                            disabled={currentPage >= pages - 1}
                                            onClick={() => onPageChange(skip + LIMIT)}
                                        >
                                            ›
                                        </button>
                                    </div>
                                )}
                            </div>

                            {loadingGames ? (
                                <div className={styles.empty}>Loading…</div>
                            ) : (
                                <div className={styles.gamesList}>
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
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    </div>;
}

export default DatabaseDialog;
