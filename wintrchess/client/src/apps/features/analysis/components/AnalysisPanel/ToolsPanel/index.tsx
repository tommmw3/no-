import React, { useMemo, useState } from "react";
import { Chess } from "chess.js";
import { useShallow } from "zustand/react/shallow";

import { StateTreeNode, getNodeParentChain } from "shared/types/game/position/StateTreeNode";
import { STARTING_FEN } from "shared/constants/utils";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";
import useAnalysisGameStore from "@analysis/stores/AnalysisGameStore";
import displayToast from "@/lib/toast";

import * as styles from "./ToolsPanel.module.css";

function getMaterialBalance(fen: string) {
    const vals: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9 };
    let white = 0, black = 0;
    for (const ch of fen.split(" ")[0]) {
        const v = vals[ch.toUpperCase()];
        if (!v) continue;
        if (ch === ch.toUpperCase()) white += v; else black += v;
    }
    return { white, black, diff: white - black };
}

function countPieces(fen: string): number {
    return [...fen.split(" ")[0]].filter(c => /[pPnNbBrRqQkK]/.test(c)).length;
}

function buildMainLineSans(root: StateTreeNode): string[] {
    const sans: string[] = [];
    let node = root;
    while (node.children && node.children.length > 0) {
        node = node.children[0];
        if (node.state.move?.san) sans.push(node.state.move.san);
    }
    return sans;
}

function getMainLine(root: StateTreeNode): StateTreeNode[] {
    const nodes: StateTreeNode[] = [];
    let node = root;
    while (node.children && node.children.length > 0) {
        node = node.children[0];
        nodes.push(node);
    }
    return nodes;
}

function ToolsPanel() {
    const { currentStateTreeNode, setCurrentStateTreeNode } = useAnalysisBoardStore(
        useShallow(state => ({
            currentStateTreeNode: state.currentStateTreeNode,
            setCurrentStateTreeNode: state.setCurrentStateTreeNode
        }))
    );

    const { analysisGame } = useAnalysisGameStore();
    const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

    const initialPosition = (analysisGame as any).initialPosition || STARTING_FEN;

    const playedUciMoves = useMemo(() => (
        getNodeParentChain(currentStateTreeNode)
            .reverse()
            .filter((node: StateTreeNode) => node.state.move)
            .map((node: StateTreeNode) => node.state.move!.uci)
    ), [currentStateTreeNode]);

    const currentFen = useMemo(() => {
        try {
            const board = new Chess(initialPosition);
            for (const move of playedUciMoves) board.move(move);
            return board.fen();
        } catch {
            return initialPosition;
        }
    }, [initialPosition, playedUciMoves]);

    const material = useMemo(() => getMaterialBalance(currentFen), [currentFen]);
    const pieceCount = useMemo(() => countPieces(currentFen), [currentFen]);
    const mainLineSans = useMemo(() => buildMainLineSans(analysisGame.stateTree), [analysisGame]);
    const mainLine = useMemo(() => getMainLine(analysisGame.stateTree), [analysisGame]);
    const classifiedNodes = useMemo(() => mainLine.filter(n => n.state.classification), [mainLine]);

    function copyToClipboard(text: string, label: string) {
        navigator.clipboard.writeText(text).then(() => {
            setCopyFeedback(`${label} copied!`);
            setTimeout(() => setCopyFeedback(null), 2000);
        });
    }

    function buildPgn(): string {
        let pgn = "";
        let moveNum = 1;
        let whiteTurn = true;
        for (const san of mainLineSans) {
            if (whiteTurn) pgn += `${moveNum}. `;
            pgn += san + " ";
            if (!whiteTurn) moveNum++;
            whiteTurn = !whiteTurn;
        }
        return pgn.trim();
    }

    function downloadPgn() {
        const pgn = buildPgn();
        const blob = new Blob([pgn], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "game.pgn";
        a.click();
        URL.revokeObjectURL(url);
    }

    function jumpToClassification(classType: string) {
        const currentIndex = mainLine.indexOf(currentStateTreeNode);
        const searchFrom = currentIndex + 1;

        const forward = mainLine.slice(searchFrom).find(
            n => n.state.classification?.toLowerCase() === classType.toLowerCase()
        );
        const wrap = mainLine.find(
            n => n.state.classification?.toLowerCase() === classType.toLowerCase()
        );

        const target = forward || wrap;
        if (target) {
            setCurrentStateTreeNode(target);
        } else {
            displayToast({ message: `No ${classType} moves in this game`, theme: "error", autoClose: 2 });
        }
    }

    const encodedFen = encodeURIComponent(currentFen);
    const shortFen = currentFen.split(" ").slice(0, 4).join("_");

    return (
        <div className={styles.wrapper}>
            {copyFeedback && (
                <div className={styles.copyFeedback}>{copyFeedback}</div>
            )}

            <div className={styles.section}>
                <div className={styles.sectionTitle}>Position</div>
                <div className={styles.fenBox}>
                    <span className={styles.fenText}>{currentFen.split(" ").slice(0, 4).join(" ")}</span>
                </div>
                <div className={styles.toolRow}>
                    <button className={styles.toolBtn} onClick={() => copyToClipboard(currentFen, "FEN")}>
                        Copy FEN
                    </button>
                    <button className={styles.toolBtn} onClick={() => copyToClipboard(buildPgn(), "PGN")}>
                        Copy PGN
                    </button>
                    <button className={styles.toolBtn} onClick={downloadPgn}>
                        Download PGN
                    </button>
                </div>
            </div>

            <div className={styles.section}>
                <div className={styles.sectionTitle}>Material Balance</div>
                <div className={styles.materialRow}>
                    <span className={styles.materialWhite}>White {material.white}</span>
                    <span className={styles.materialSep}>vs</span>
                    <span className={styles.materialBlack}>Black {material.black}</span>
                    {material.diff !== 0 && (
                        <span className={material.diff > 0 ? styles.advantageWhite : styles.advantageBlack}>
                            {material.diff > 0 ? `+${material.diff} White` : `${Math.abs(material.diff)} Black`}
                        </span>
                    )}
                </div>
            </div>

            <div className={styles.section}>
                <div className={styles.sectionTitle}>Critical Moments</div>
                <div className={styles.toolRow}>
                    <button className={styles.toolBtnRed} onClick={() => jumpToClassification("Blunder")}>
                        Blunder ??
                    </button>
                    <button className={styles.toolBtnOrange} onClick={() => jumpToClassification("Mistake")}>
                        Mistake ?
                    </button>
                    <button className={styles.toolBtnGold} onClick={() => jumpToClassification("Brilliant")}>
                        Brilliant !!
                    </button>
                    <button className={styles.toolBtnBlue} onClick={() => jumpToClassification("Inaccuracy")}>
                        Inaccuracy ?!
                    </button>
                </div>
                {classifiedNodes.length > 0 ? (
                    <div className={styles.classSummary}>
                        {(["Blunder", "Mistake", "Inaccuracy", "Brilliant"] as const).map(cls => {
                            const count = classifiedNodes.filter(
                                n => n.state.classification?.toLowerCase() === cls.toLowerCase()
                            ).length;
                            return count > 0 ? (
                                <span key={cls} className={styles.classCount}>
                                    {count} {cls}{count !== 1 ? "s" : ""}
                                </span>
                            ) : null;
                        })}
                    </div>
                ) : (
                    <div className={styles.hint}>Analyse the game first to see critical moments.</div>
                )}
            </div>

            <div className={styles.section}>
                <div className={styles.sectionTitle}>External Analysis</div>
                <div className={styles.toolRow}>
                    <a className={styles.toolLink} href={`https://lichess.org/analysis/${shortFen}`} target="_blank" rel="noopener noreferrer">
                        Open in Lichess
                    </a>
                    <a className={styles.toolLink} href={`https://www.chess.com/analysis?fen=${encodedFen}`} target="_blank" rel="noopener noreferrer">
                        Chess.com Analysis
                    </a>
                </div>
            </div>

            <div className={styles.section}>
                <div className={styles.sectionTitle}>
                    Endgame Tablebase
                    {pieceCount <= 7
                        ? <span className={styles.badge}>Available</span>
                        : <span className={styles.badgeGrey}>{pieceCount} pieces</span>
                    }
                </div>
                {pieceCount <= 7 ? (
                    <div className={styles.toolRow}>
                        <a className={styles.toolLinkGreen} href={`https://tablebase.lichess.ovh/?fen=${encodedFen}`} target="_blank" rel="noopener noreferrer">
                            Syzygy Tablebase (Lichess)
                        </a>
                    </div>
                ) : (
                    <div className={styles.hint}>
                        Tablebase lookup available when ≤7 pieces remain.
                    </div>
                )}
            </div>

            <div className={styles.section}>
                <div className={styles.sectionTitle}>Opening Reference</div>
                <div className={styles.toolRow}>
                    <a className={styles.toolLink} href="https://lichess.org/opening" target="_blank" rel="noopener noreferrer">
                        Lichess Explorer
                    </a>
                    <a className={styles.toolLink} href="https://www.chess.com/openings" target="_blank" rel="noopener noreferrer">
                        Chess.com Openings
                    </a>
                </div>
                {mainLineSans.length > 0 && (
                    <div className={styles.moveLine}>
                        {mainLineSans.slice(0, 10).join(" ")}{mainLineSans.length > 10 ? " ..." : ""}
                    </div>
                )}
            </div>
        </div>
    );
}

export default ToolsPanel;
