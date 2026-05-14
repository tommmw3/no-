import React, { lazy } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";

import parsePgn from "@/lib/games/pgn";
import parseStateTree from "shared/lib/stateTree/parse";
import displayToast from "@/lib/toast";

import AnalysisTab from "@analysis/constants/AnalysisTab";
import useSettingsStore from "@/stores/SettingsStore";
import { useAnalysisGameStore } from "@analysis/stores/AnalysisGameStore";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";
import useAnalysisTabStore from "@analysis/stores/AnalysisTabStore";
import ClassifiedMoveCard from "@analysis/components/report/ClassifiedMoveCard";
import StateTreeTraverser from "@/components/chess/StateTreeTraverser";

import TabBar from "./TabBar";
import AnalysisProgress from "./AnalysisProgress";
import RealtimeEngineArea from "./RealtimeEngineArea";
import GameSelection from "./GameSelection";
import GameReport from "./GameReport";
import GameAnalysis from "./GameAnalysis";
import DatabasePanel from "./DatabasePanel";
import EvaluationGraphArea from "./GameReport/EvaluationGraphArea";
import AnalysisPanelProps from "./AnalysisPanelProps";
import * as styles from "./AnalysisPanel.module.css";

const OptionsToolbar = lazy(() => import("@analysis/components/OptionsToolbar"));

function AnalysisPanel({
    className,
    style
}: AnalysisPanelProps) {
    const { t } = useTranslation("analysis");

    const settings = useSettingsStore(state => state.settings.analysis);

    const { setAnalysisGame, setGameAnalysisOpen, gameAnalysisOpen } = useAnalysisGameStore(
        useShallow(state => ({
            setAnalysisGame: state.setAnalysisGame,
            setGameAnalysisOpen: state.setGameAnalysisOpen,
            gameAnalysisOpen: state.gameAnalysisOpen
        }))
    );

    const { currentStateTreeNode, setCurrentStateTreeNode } = useAnalysisBoardStore(
        useShallow(state => ({
            currentStateTreeNode: state.currentStateTreeNode,
            setCurrentStateTreeNode: state.setCurrentStateTreeNode
        }))
    );

    const { activeTab } = useAnalysisTabStore();

    function handleLoadPgn(pgn: string) {
        try {
            const game = parsePgn(pgn);
            const analysisGame = {
                ...game,
                stateTree: parseStateTree(game)
            };

            setAnalysisGame(analysisGame);
            setCurrentStateTreeNode(analysisGame.stateTree);
            setGameAnalysisOpen(true);

            displayToast({ message: "Game loaded from database", theme: "success", autoClose: 3 });
        } catch {
            displayToast({ message: "Failed to load game", theme: "error" });
        }
    }

    function renderTabContent() {
        if (!gameAnalysisOpen) {
            return <GameSelection/>;
        }

        if (activeTab === AnalysisTab.REPORT) return <GameReport/>;
        if (activeTab === AnalysisTab.ANALYSIS) return <GameAnalysis/>;
        if (activeTab === AnalysisTab.DATABASE) return <DatabasePanel onLoadPgn={handleLoadPgn}/>;

        return <GameReport/>;
    }

    const showEvalGraph = (
        gameAnalysisOpen
        && activeTab !== AnalysisTab.DATABASE
    );

    return <div
        className={`${styles.wrapper} ${className}`}
        style={style}
    >
        <div className={styles.header}>
            <div className={styles.title}>
                {t("title")}
            </div>

            {gameAnalysisOpen && <TabBar/>}
        </div>

        <div className={styles.components}>
            <OptionsToolbar/>

            <AnalysisProgress/>

            {(gameAnalysisOpen && settings.engine.enabled
                && activeTab !== AnalysisTab.DATABASE)
                && <RealtimeEngineArea/>
            }

            {gameAnalysisOpen
                && currentStateTreeNode.state.move
                && !settings.classifications.hide
                && activeTab !== AnalysisTab.DATABASE
                && (
                    settings.engine.enabled
                    || currentStateTreeNode.state.classification
                )
                && <ClassifiedMoveCard/>
            }

            {renderTabContent()}
        </div>

        {showEvalGraph && (
            <div className={styles.evalGraphContainer}>
                <EvaluationGraphArea/>
            </div>
        )}

        <div className={styles.traverserContainer}>
            <StateTreeTraverser className={styles.traverser} />
        </div>
    </div>;
}

export default AnalysisPanel;
