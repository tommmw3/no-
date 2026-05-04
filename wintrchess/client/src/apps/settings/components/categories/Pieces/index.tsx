import React, { useEffect, useRef, useState } from "react";

import useSettingsStore from "@/stores/SettingsStore";
import Button from "@/components/common/Button";
import Separator from "@/components/common/Separator";

import * as categoryStyles from "../Category.module.css";
import * as styles from "./Pieces.module.css";

import iconInterfaceDelete from "@assets/img/interface/delete.svg";
import iconAdd from "@assets/img/interface/add.svg";

const PIECE_CODES = [
    { code: "wK", label: "White King" },
    { code: "wQ", label: "White Queen" },
    { code: "wR", label: "White Rook" },
    { code: "wB", label: "White Bishop" },
    { code: "wN", label: "White Knight" },
    { code: "wP", label: "White Pawn" },
    { code: "bK", label: "Black King" },
    { code: "bQ", label: "Black Queen" },
    { code: "bR", label: "Black Rook" },
    { code: "bB", label: "Black Bishop" },
    { code: "bN", label: "Black Knight" },
    { code: "bP", label: "Black Pawn" }
];

const VALID_PIECE_CODES = new Set(PIECE_CODES.map(p => p.code));

interface AvailablePiece {
    code: string;
    url: string;
}

function Pieces() {
    const { settings, setSettings } = useSettingsStore();

    const [availablePieces, setAvailablePieces] = useState<Record<string, string>>({});
    const [uploading, setUploading] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [pendingPieceCode, setPendingPieceCode] = useState<string | null>(null);

    useEffect(() => {
        fetchAvailable();
    }, []);

    async function fetchAvailable() {
        try {
            const res = await fetch("/api/pieces/available");
            const data = await res.json();
            const map: Record<string, string> = {};
            for (const p of (data.pieces as AvailablePiece[])) {
                map[p.code] = p.url;
            }
            setAvailablePieces(map);
        } catch {}
    }

    function triggerUpload(pieceCode: string) {
        setPendingPieceCode(pieceCode);
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
            fileInputRef.current.click();
        }
    }

    async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file || !pendingPieceCode) return;

        const ext = file.name.split(".").pop()?.toLowerCase() || "";
        const baseName = file.name.replace(/\.[^.]+$/, "");

        if (!["svg", "png", "jpg", "jpeg", "webp"].includes(ext)) {
            setError("Only SVG, PNG, JPG, or WebP files are accepted.");
            return;
        }

        if (baseName !== pendingPieceCode && !VALID_PIECE_CODES.has(baseName)) {
            setError(
                `Files must be named after a valid piece code (e.g. wK.png, bQ.svg). ` +
                `Valid codes: ${[...VALID_PIECE_CODES].join(", ")}`
            );
            return;
        }

        const actualCode = VALID_PIECE_CODES.has(baseName) ? baseName : pendingPieceCode;

        setError(null);
        setSuccess(null);
        setUploading(actualCode);

        try {
            const res = await fetch(`/api/pieces/upload`, {
                method: "POST",
                headers: {
                    "Content-Type": file.type || "application/octet-stream",
                    "X-Piece-Code": actualCode
                },
                body: file
            });

            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                setError(data.error || "Upload failed.");
            } else {
                const data = await res.json();
                setAvailablePieces(prev => ({ ...prev, [actualCode]: data.url + "?t=" + Date.now() }));
                setSuccess(`${actualCode} uploaded successfully.`);

                if (!settings.themes.pieceSet) {
                    setSettings(draft => {
                        draft.themes.pieceSet = "custom";
                        return draft;
                    });
                }
            }
        } catch {
            setError("Upload failed. Please try again.");
        } finally {
            setUploading(null);
        }
    }

    async function deletePiece(code: string) {
        try {
            await fetch(`/api/pieces/upload/${code}`, { method: "DELETE" });
            setAvailablePieces(prev => {
                const next = { ...prev };
                delete next[code];
                return next;
            });
            setSuccess(`${code} removed.`);
        } catch {
            setError("Failed to remove piece.");
        }
    }

    function toggleCustomSet() {
        setSettings(draft => {
            draft.themes.pieceSet = draft.themes.pieceSet === "custom" ? "" : "custom";
            return draft;
        });
    }

    const hasCustomPieces = Object.keys(availablePieces).length > 0;

    return <div className={categoryStyles.wrapper}>
        <b className={categoryStyles.header}>Piece Customization</b>

        <Separator className={categoryStyles.separator} />

        <div className={categoryStyles.setting}>
            <span>Use custom pieces</span>
            <label className={styles.toggle}>
                <input
                    type="checkbox"
                    checked={settings.themes.pieceSet === "custom"}
                    onChange={toggleCustomSet}
                    disabled={!hasCustomPieces}
                />
                <span className={styles.toggleSlider} />
            </label>
        </div>

        {!hasCustomPieces && (
            <p className={styles.hint}>
                Upload piece images below to enable custom pieces.
                Files must be named with a valid piece code (e.g. <code>wK.png</code>, <code>bQ.svg</code>).
            </p>
        )}

        <b className={categoryStyles.subheader}>Upload Pieces</b>

        <p className={styles.hint}>
            Only files named with valid piece codes are accepted
            (wK, wQ, wR, wB, wN, wP, bK, bQ, bR, bB, bN, bP).
            Supported formats: SVG, PNG, JPG, WebP.
        </p>

        {error && <div className={styles.error}>{error}</div>}
        {success && <div className={styles.successMsg}>{success}</div>}

        <input
            ref={fileInputRef}
            type="file"
            accept=".svg,.png,.jpg,.jpeg,.webp"
            style={{ display: "none" }}
            onChange={onFileSelected}
        />

        <div className={styles.piecesGrid}>
            {PIECE_CODES.map(({ code, label }) => (
                <div key={code} className={styles.pieceSlot}>
                    <span className={styles.pieceLabel}>{label}</span>
                    <span className={styles.pieceCode}>{code}</span>

                    <div className={styles.piecePreview}>
                        {availablePieces[code]
                            ? <img
                                src={availablePieces[code]}
                                className={styles.pieceImg}
                                alt={label}
                            />
                            : <span className={styles.pieceEmpty}>—</span>
                        }
                    </div>

                    <div className={styles.pieceActions}>
                        <Button
                            icon={iconAdd}
                            iconSize="16px"
                            disabled={uploading === code}
                            onClick={() => triggerUpload(code)}
                        >
                            {uploading === code ? "Uploading…" : availablePieces[code] ? "Replace" : "Upload"}
                        </Button>

                        {availablePieces[code] && (
                            <Button
                                icon={iconInterfaceDelete}
                                iconSize="16px"
                                onClick={() => deletePiece(code)}
                            />
                        )}
                    </div>
                </div>
            ))}
        </div>
    </div>;
}

export default Pieces;
