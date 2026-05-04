import React, { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";

import { getNodeChain } from "shared/types/game/position/StateTreeNode";
import { getTopEngineLine } from "shared/types/game/position/EngineLine";
import { stringifyEvaluation } from "shared/lib/utils/chess";
import PieceColour from "shared/constants/PieceColour";
import {
    classificationImages,
    classificationColours
} from "@analysis/constants/classifications";
import useAnalysisGameStore from "@analysis/stores/AnalysisGameStore";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";
import playBoardSound from "@/lib/boardSounds";

import * as styles from "./MovesFeedbackList.module.css";

function MovesFeedbackList() {
    const analysisGame = useAnalysisGameStore(state => state.analysisGame);

    const {
        currentStateTreeNodeUpdate,
        currentStateTreeNode,
        setCurrentStateTreeNode
    } = useAnalysisBoardStore(
        useShallow(state => ({
            currentStateTreeNodeUpdate: state.currentStateTreeNodeUpdate,
            currentStateTreeNode: state.currentStateTreeNode,
            setCurrentStateTreeNode: state.setCurrentStateTreeNode
        }))
    );

    const nodeChain = useMemo(() => (
        getNodeChain(analysisGame.stateTree)
    ), [analysisGame, currentStateTreeNodeUpdate]);

    const movePairs = useMemo(() => {
        const moves = nodeChain.filter(n => n.state.move);
        const pairs: Array<{
            number: number;
            white: typeof moves[0] | null;
            black: typeof moves[0] | null;
        }> = [];

        for (let i = 0; i < moves.length; i += 2) {
            const white = moves[i].state.moveColour === PieceColour.WHITE
                ? moves[i]
                : null;
            const black = moves[i].state.moveColour === PieceColour.BLACK
                ? moves[i]
                : (moves[i + 1]?.state.moveColour === PieceColour.BLACK
                    ? moves[i + 1]
                    : null
                );

            if (white) {
                pairs.push({
                    number: Math.ceil((i + 2) / 2),
                    white,
                    black: moves[i + 1] || null
                });
            } else {
                pairs.push({
                    number: Math.ceil((i + 1) / 2),
                    white: null,
                    black: moves[i]
                });
            }
        }

        return pairs;
    }, [nodeChain]);

    function getEvalStr(node: (typeof nodeChain)[0]) {
        const line = getTopEngineLine(node.state.engineLines);
        if (!line) return null;
        return stringifyEvaluation(line.evaluation, true, 1);
    }

    function handleClick(node: (typeof nodeChain)[0]) {
        if (node === currentStateTreeNode) return;
        setCurrentStateTreeNode(node);
        playBoardSound(node);
    }

    if (movePairs.length === 0) return null;

    return <div className={styles.wrapper}>
        <div className={styles.header}>
            <span className={styles.headerNum}>#</span>
            <span className={styles.headerSide}>White</span>
            <span className={styles.headerSide}>Black</span>
        </div>

        {movePairs.map(pair => (
            <div key={pair.number} className={styles.row}>
                <span className={styles.moveNum}>{pair.number}.</span>

                {pair.white
                    ? <div
                        className={`${styles.moveCell} ${currentStateTreeNode === pair.white ? styles.moveCellActive : ""}`}
                        onClick={() => pair.white && handleClick(pair.white)}
                    >
                        {pair.white.state.classification && <img
                            className={styles.classifIcon}
                            src={classificationImages[pair.white.state.classification]}
                        />}
                        <span
                            className={styles.moveSan}
                            style={pair.white.state.classification
                                ? { color: classificationColours[pair.white.state.classification] }
                                : undefined
                            }
                        >
                            {pair.white.state.move?.san || "?"}
                        </span>
                        {getEvalStr(pair.white) !== null && (
                            <span className={styles.moveEval}>{getEvalStr(pair.white)}</span>
                        )}
                    </div>
                    : <div className={styles.emptyCell}/>
                }

                {pair.black
                    ? <div
                        className={`${styles.moveCell} ${currentStateTreeNode === pair.black ? styles.moveCellActive : ""}`}
                        onClick={() => pair.black && handleClick(pair.black)}
                    >
                        {pair.black.state.classification && <img
                            className={styles.classifIcon}
                            src={classificationImages[pair.black.state.classification]}
                        />}
                        <span
                            className={styles.moveSan}
                            style={pair.black.state.classification
                                ? { color: classificationColours[pair.black.state.classification] }
                                : undefined
                            }
                        >
                            {pair.black.state.move?.san || "?"}
                        </span>
                        {getEvalStr(pair.black) !== null && (
                            <span className={styles.moveEval}>{getEvalStr(pair.black)}</span>
                        )}
                    </div>
                    : <div className={styles.emptyCell}/>
                }
            </div>
        ))}
    </div>;
}

export default MovesFeedbackList;
