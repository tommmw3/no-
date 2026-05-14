import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Options as HotkeyOptions, useHotkeys } from "react-hotkeys-hook";

import { getNodeChain } from "shared/types/game/position/StateTreeNode";
import useAnalysisGameStore from "@analysis/stores/AnalysisGameStore";
import useAnalysisBoardStore from "@analysis/stores/AnalysisBoardStore";
import playBoardSound from "@/lib/boardSounds";

import StateTreeTraverserProps from "./StateTreeTraverserProps";
import * as styles from "./StateTreeTraverser.module.css";

type Interval = ReturnType<typeof setInterval>;

const hotkeyConfig: HotkeyOptions = { preventDefault: true };

function IconFirst() {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <rect x="2" y="3" width="2.5" height="12" rx="1" fill="currentColor"/>
            <path d="M14.5 4.5L7 9l7.5 4.5V4.5z" fill="currentColor"/>
        </svg>
    );
}

function IconBack() {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M11 4.5L4.5 9 11 13.5V4.5z" fill="currentColor"/>
            <path d="M15 4.5L8.5 9 15 13.5V4.5z" fill="currentColor"/>
        </svg>
    );
}

function IconPlay() {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M5 3.5L15 9 5 14.5V3.5z" fill="currentColor"/>
        </svg>
    );
}

function IconPause() {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <rect x="4" y="3" width="3.5" height="12" rx="1.2" fill="currentColor"/>
            <rect x="10.5" y="3" width="3.5" height="12" rx="1.2" fill="currentColor"/>
        </svg>
    );
}

function IconForward() {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M7 4.5L13.5 9 7 13.5V4.5z" fill="currentColor"/>
            <path d="M3 4.5L9.5 9 3 13.5V4.5z" fill="currentColor"/>
        </svg>
    );
}

function IconLast() {
    return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <rect x="13.5" y="3" width="2.5" height="12" rx="1" fill="currentColor"/>
            <path d="M3.5 4.5L11 9l-7.5 4.5V4.5z" fill="currentColor"/>
        </svg>
    );
}

function StateTreeTraverser({ className, style }: StateTreeTraverserProps) {
    const { t } = useTranslation("analysis");

    const { analysisGame } = useAnalysisGameStore();

    const {
        currentStateTreeNode,
        setCurrentStateTreeNode,
        autoplayEnabled,
        setAutoplayEnabled
    } = useAnalysisBoardStore();

    const autoplayIntervalRef = useRef<Interval>();

    useEffect(() => {
        if (autoplayEnabled) {
            traverseForwards();
            autoplayIntervalRef.current = setInterval(traverseForwards, 1000);
        } else {
            clearInterval(autoplayIntervalRef.current);
        }
    }, [autoplayEnabled]);

    function traverseToBeginning() {
        setCurrentStateTreeNode(analysisGame.stateTree);
        setAutoplayEnabled(false);
    }

    function traverseToEnd() {
        const finalNode = getNodeChain(analysisGame.stateTree).at(-1)
            || analysisGame.stateTree;
        setCurrentStateTreeNode(finalNode);
        playBoardSound(finalNode);
        setAutoplayEnabled(false);
    }

    function traverseBackwards() {
        if (!currentStateTreeNode.parent) return;
        setCurrentStateTreeNode(currentStateTreeNode.parent);
        playBoardSound(currentStateTreeNode);
        setAutoplayEnabled(false);
    }

    function traverseForwards() {
        setCurrentStateTreeNode(currentNode => {
            const priorityChild = currentNode.children.at(0);
            if (priorityChild) {
                playBoardSound(priorityChild);
                return priorityChild;
            } else {
                setAutoplayEnabled(false);
                return currentNode;
            }
        });
    }

    useHotkeys("up, shift+left", traverseToBeginning, hotkeyConfig);
    useHotkeys("down, shift+right", traverseToEnd, hotkeyConfig);
    useHotkeys("left", traverseBackwards, hotkeyConfig);
    useHotkeys("right", traverseForwards, hotkeyConfig);

    return (
        <div className={`${styles.wrapper} ${className}`} style={style}>
            <button
                className={styles.navBtn}
                onClick={traverseToBeginning}
                title={t("stateTreeTraverser.beginning")}
            >
                <IconFirst/>
            </button>

            <button
                className={styles.navBtn}
                onClick={traverseBackwards}
                title={t("stateTreeTraverser.back")}
            >
                <IconBack/>
            </button>

            <button
                className={`${styles.navBtn} ${styles.playBtn}`}
                onClick={() => setAutoplayEnabled(!autoplayEnabled)}
                title={autoplayEnabled
                    ? t("stateTreeTraverser.pause")
                    : t("stateTreeTraverser.play")
                }
            >
                {autoplayEnabled ? <IconPause/> : <IconPlay/>}
            </button>

            <button
                className={styles.navBtn}
                onClick={traverseForwards}
                title={t("stateTreeTraverser.next")}
            >
                <IconForward/>
            </button>

            <button
                className={styles.navBtn}
                onClick={traverseToEnd}
                title={t("stateTreeTraverser.end")}
            >
                <IconLast/>
            </button>
        </div>
    );
}

export default StateTreeTraverser;
