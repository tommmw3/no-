import React from "react";

import { getGameAccuracy } from "shared/lib/reporter/accuracy";
import useAnalysisGameStore from "@analysis/stores/AnalysisGameStore";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";
import AccuraciesCard from "@analysis/components/report/AccuraciesCard";
import ClassificationCountCard from "@analysis/components/report/ClassificationCountCard";

import MovesFeedbackList from "./MovesFeedbackList";
import * as styles from "./GameReport.module.css";

function GameReport() {
    const analysisGame = useAnalysisGameStore(state => state.analysisGame);

    useAnalysisBoardStore(state => state.currentStateTreeNodeUpdate);

    const accuracies = getGameAccuracy(analysisGame.stateTree);

    return <div className={styles.wrapper}>
        <div className={styles.topSection}>
            <AccuraciesCard accuracies={accuracies} />
        </div>

        <MovesFeedbackList />

        <div className={styles.bottomSection}>
            <ClassificationCountCard analysisGame={analysisGame} />
        </div>
    </div>;
}

export default GameReport;
