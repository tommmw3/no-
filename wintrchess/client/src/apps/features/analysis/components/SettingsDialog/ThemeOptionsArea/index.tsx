import React from "react";

import useSettingsStore from "@/stores/SettingsStore";

import * as parentStyles from "../SettingsDialog.module.css";
import * as styles from "./ThemeOptionsArea.module.css";

interface BoardPreset {
    name: string;
    light: string;
    dark: string;
}

const BOARD_PRESETS: BoardPreset[] = [
    { name: "Classic", light: "#f0d9b5", dark: "#b58863" },
    { name: "Green", light: "#ffffdd", dark: "#86a666" },
    { name: "Ocean", light: "#dee3e6", dark: "#8ca2ad" },
    { name: "Midnight", light: "#adbecf", dark: "#6290a5" },
    { name: "Purple", light: "#e8d5e8", dark: "#9c6f9c" },
    { name: "Walnut", light: "#e8d5b0", dark: "#8b5e3c" },
    { name: "Slate", light: "#dce3e5", dark: "#7a9098" },
    { name: "Ice", light: "#e8f2f8", dark: "#6aabbc" },
];

interface PiecePreset {
    name: string;
    value: string;
    icon: string;
}

const PIECE_PRESETS: PiecePreset[] = [
    { name: "Standard", value: "standard", icon: "♟" },
    { name: "Default", value: "", icon: "♞" },
];

function Swatch({ light, dark }: { light: string; dark: string }) {
    return (
        <div className={styles.presetSwatch}>
            <div style={{ background: light }}/>
            <div style={{ background: dark }}/>
            <div style={{ background: dark }}/>
            <div style={{ background: light }}/>
        </div>
    );
}

function ThemeOptionsArea() {
    const { settings, setSettings } = useSettingsStore();

    const currentLight = settings.themes.board.lightSquareColour;
    const currentDark = settings.themes.board.darkSquareColour;
    const currentPiece = settings.themes.piece;

    function applyPreset(preset: BoardPreset) {
        setSettings(draft => {
            draft.themes.board.lightSquareColour = preset.light;
            draft.themes.board.darkSquareColour = preset.dark;
            return draft;
        });
    }

    function isActivePreset(preset: BoardPreset) {
        return preset.light === currentLight && preset.dark === currentDark;
    }

    function setCustomLight(hex: string) {
        if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
        setSettings(draft => { draft.themes.board.lightSquareColour = hex; return draft; });
    }

    function setCustomDark(hex: string) {
        if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
        setSettings(draft => { draft.themes.board.darkSquareColour = hex; return draft; });
    }

    function applyPieceSet(value: string) {
        setSettings(draft => { draft.themes.piece = value; return draft; });
    }

    return (
        <>
            <span className={parentStyles.header}>
                Board &amp; Appearance
            </span>

            <div className={styles.sectionHeader}>Board Theme</div>

            <div className={styles.presetGrid}>
                {BOARD_PRESETS.map(preset => (
                    <div
                        key={preset.name}
                        className={`${styles.presetCard} ${isActivePreset(preset) ? styles.presetCardActive : ""}`}
                        onClick={() => applyPreset(preset)}
                    >
                        <Swatch light={preset.light} dark={preset.dark}/>
                        <span className={styles.presetName}>{preset.name}</span>
                    </div>
                ))}
            </div>

            <div className={styles.sectionHeader}>Custom Colors</div>

            <div className={styles.customColorRow}>
                <span className={styles.colorLabel}>Light squares</span>
                <input
                    type="color"
                    className={styles.colorInput}
                    value={currentLight}
                    onChange={e => setCustomLight(e.target.value)}
                />
            </div>

            <div className={styles.customColorRow}>
                <span className={styles.colorLabel}>Dark squares</span>
                <input
                    type="color"
                    className={styles.colorInput}
                    value={currentDark}
                    onChange={e => setCustomDark(e.target.value)}
                />
            </div>

            <div className={styles.sectionHeader}>Piece Style</div>

            <div className={styles.pieceGrid}>
                {PIECE_PRESETS.map(preset => (
                    <div
                        key={preset.name}
                        className={`${styles.pieceCard} ${currentPiece === preset.value ? styles.pieceCardActive : ""}`}
                        onClick={() => applyPieceSet(preset.value)}
                    >
                        <span className={styles.pieceIcon}>{preset.icon}</span>
                        <span className={styles.pieceName}>{preset.name}</span>
                    </div>
                ))}
            </div>
        </>
    );
}

export default ThemeOptionsArea;
