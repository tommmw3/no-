import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Tooltip } from "react-tooltip";
import { floor, clamp } from "lodash-es";

import EngineVersion from "shared/constants/EngineVersion";
import EngineArrowType from "@analysis/constants/EngineArrowType";
import useSettingsStore from "@/stores/SettingsStore";
import LogMessage from "@/components/common/LogMessage";
import DropdownSetting from "@/components/settings/DropdownSetting";
import NumberSetting from "@/components/settings/NumberSetting";
import SwitchSetting from "@/components/settings/SwitchSetting";

import * as styles from "../SettingsDialog.module.css";
import * as eoStyles from "./EngineOptionsArea.module.css";

interface EngineProfile {
    id: string;
    name: string;
    desc: string;
    tag: string;
    version: EngineVersion;
    depth: number;
    threads: number;
    lines: number;
    timeLimit?: number;
    isCombined?: boolean;
}

const builtInProfiles: EngineProfile[] = [
    {
        id: "quick",
        name: "Quick",
        desc: "Blitz & Bullet games",
        tag: "SF17 Lite · 5 sec",
        version: EngineVersion.STOCKFISH_17_LITE,
        depth: 18, threads: 1, lines: 1, timeLimit: 5
    },
    {
        id: "standard",
        name: "Standard",
        desc: "Rapid & Classical",
        tag: "SF17 Lite · 12 sec",
        version: EngineVersion.STOCKFISH_17_LITE,
        depth: 22, threads: 2, lines: 2, timeLimit: 12
    },
    {
        id: "deep",
        name: "Deep",
        desc: "Serious post-game study",
        tag: "SF17 Full · 30 sec",
        version: EngineVersion.STOCKFISH_17,
        depth: 25, threads: 4, lines: 2, timeLimit: 30
    },
    {
        id: "correspondence",
        name: "Correspondence",
        desc: "Maximum strength",
        tag: "SF17 Full · 90 sec",
        version: EngineVersion.STOCKFISH_17,
        depth: 28, threads: 8, lines: 3, timeLimit: 90
    },
    {
        id: "combined",
        name: "Combined",
        desc: "Lite + Full parallel",
        tag: "SF17 Lite + SF17 Full",
        version: EngineVersion.COMBINED,
        depth: 22, threads: 4, lines: 2, timeLimit: 20,
        isCombined: true
    },
    {
        id: "asm",
        name: "Legacy",
        desc: "No WASM fallback",
        tag: "SF17 ASM · 8 sec",
        version: EngineVersion.STOCKFISH_17_ASM,
        depth: 18, threads: 1, lines: 2, timeLimit: 8
    }
];

interface CustomEngine {
    name: string;
    path: string;
    size: number;
}

function formatBytes(b: number): string {
    if (b < 1024) return b + " B";
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB";
    return (b / (1024 * 1024)).toFixed(1) + " MB";
}

function detectActiveProfile(version: EngineVersion, depth: number, threads: number): string {
    const match = builtInProfiles.find(
        p => p.version === version && p.depth === depth && p.threads === threads
    );
    return match?.id || "custom";
}

function EngineOptionsArea() {
    const { t, i18n } = useTranslation(["analysis", "common"]);
    const { settings, setSettings } = useSettingsStore();
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [customEngines, setCustomEngines] = useState<CustomEngine[]>([]);
    const [uploading, setUploading] = useState(false);
    const [uploadMsg, setUploadMsg] = useState<string | null>(null);

    const activeProfileId = detectActiveProfile(
        settings.analysis.engine.version,
        settings.analysis.engine.depth,
        settings.analysis.engine.threads
    );

    useEffect(() => {
        fetch("/api/engines/custom/list")
            .then(r => r.json())
            .then(d => setCustomEngines(d.engines || []))
            .catch(() => {});
    }, []);

    function selectProfile(profile: EngineProfile) {
        setSettings(draft => {
            draft.analysis.engine.version = profile.version;
            draft.analysis.engine.depth = profile.depth;
            draft.analysis.engine.threads = Math.min(
                profile.threads, navigator.hardwareConcurrency || 8
            );
            draft.analysis.engine.lines = profile.lines;
            if (profile.timeLimit !== undefined) {
                draft.analysis.engine.timeLimitEnabled = true;
                draft.analysis.engine.timeLimit = profile.timeLimit;
            }
            return draft;
        });
    }

    async function onEngineFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.name.endsWith(".js")) {
            setUploadMsg("Only .js engine worker files are supported.");
            return;
        }
        setUploading(true);
        setUploadMsg("Uploading engine…");
        try {
            const res = await fetch("/api/engines/upload", {
                method: "POST",
                headers: {
                    "Content-Type": "application/octet-stream",
                    "X-Filename": file.name
                },
                body: file
            });
            const data = await res.json();
            if (res.ok) {
                setUploadMsg(`Engine "${data.name}" uploaded successfully.`);
                fetch("/api/engines/custom/list")
                    .then(r => r.json())
                    .then(d => setCustomEngines(d.engines || []))
                    .catch(() => {});
                setTimeout(() => setUploadMsg(null), 4000);
            } else {
                setUploadMsg(data.error || "Upload failed.");
            }
        } catch {
            setUploadMsg("Upload failed. Please try again.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    const engineArrowsOptions = useMemo(() => [
        { label: t("disabled", { ns: "common" }), value: EngineArrowType.DISABLED },
        { label: t("settings.engine.suggestionArrows.continuation"), value: EngineArrowType.TOP_CONTINUATION },
        { label: t("settings.engine.suggestionArrows.alternative"), value: EngineArrowType.TOP_ALTERNATIVE }
    ], [i18n.language]);

    return <>
        <span className={styles.header}>
            {t("settings.engine.title")}
        </span>

        <span className={styles.setting}>
            <span>{t("enabled", { ns: "common" })}</span>
            <SwitchSetting
                defaultChecked={settings.analysis.engine.enabled}
                onChange={checked => setSettings(draft => {
                    draft.analysis.engine.enabled = checked;
                    return draft;
                })}
            />
        </span>

        <div className={eoStyles.sectionHeader}>Engine Profiles</div>

        <div className={eoStyles.profileGrid}>
            {builtInProfiles.map(profile => (
                <div
                    key={profile.id}
                    className={`${eoStyles.profileCard} ${activeProfileId === profile.id ? eoStyles.profileCardActive : ""}`}
                    onClick={() => selectProfile(profile)}
                >
                    <div className={eoStyles.profileName}>{profile.name}</div>
                    <div className={eoStyles.profileDesc}>{profile.desc}</div>
                    <div className={`${eoStyles.profileTag} ${profile.isCombined ? eoStyles.profileTagCombined : ""}`}>
                        {profile.tag}
                    </div>
                </div>
            ))}
        </div>

        {settings.analysis.engine.version === EngineVersion.COMBINED && (
            <div className={eoStyles.engineInfoBox}>
                Combined Engine runs Stockfish 17 Lite and Stockfish 17 Full simultaneously,
                merging evaluations from both workers. The deeper (Full) result takes priority
                while Lite provides fast initial feedback.
            </div>
        )}

        <div className={eoStyles.sectionHeader}>Upload Custom Engine</div>

        <div className={eoStyles.uploadArea}>
            <button
                className={eoStyles.uploadBtn}
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
            >
                {uploading ? "Uploading…" : "+ Upload Engine  (.js UCI Worker)"}
            </button>
            <div className={eoStyles.uploadHint}>
                Accepts any UCI-compatible JavaScript Web Worker (max 50 MB)
            </div>
            <input
                ref={fileInputRef}
                type="file"
                accept=".js"
                style={{ display: "none" }}
                onChange={onEngineFileSelected}
            />
            {uploadMsg && (
                <div style={{ fontSize: "0.78rem", color: "#aaa", textAlign: "center" }}>
                    {uploadMsg}
                </div>
            )}
        </div>

        {customEngines.length > 0 && (
            <div className={eoStyles.customEngineList}>
                {customEngines.map(engine => (
                    <div key={engine.name} className={eoStyles.customEngineRow}>
                        <span className={eoStyles.customEngineName}>{engine.name}</span>
                        <span className={eoStyles.customEngineSize}>{formatBytes(engine.size)}</span>
                        <button
                            className={eoStyles.customEngineDelete}
                            onClick={async () => {
                                await fetch(`/api/engines/custom/${encodeURIComponent(engine.name + ".js")}`, { method: "DELETE" });
                                setCustomEngines(prev => prev.filter(e => e.name !== engine.name));
                            }}
                            title="Remove engine"
                        >
                            ×
                        </button>
                    </div>
                ))}
            </div>
        )}

        <div className={eoStyles.sectionHeader}>Fine-Tune</div>

        <div className={styles.setting}>
            <span data-tooltip-id="settings-engine-depth">{t("settings.engine.depth")}</span>
            <Tooltip id="settings-engine-depth" content={t("settings.engine.descriptions.depth")} delayShow={500} className={styles.settingDescription} />
            <NumberSetting
                min={10} max={99}
                defaultValue={settings.analysis.engine.depth}
                onChange={value => setSettings(draft => { draft.analysis.engine.depth = floor(clamp(value, 10, 99)); return draft; })}
                style={{ width: "180px" }}
            />
        </div>

        <div className={styles.setting}>
            <span data-tooltip-id="settings-engine-threads">{t("settings.engine.threads")}</span>
            <Tooltip id="settings-engine-threads" content={t("settings.engine.descriptions.threads")} delayShow={500} className={styles.settingDescription} />
            <NumberSetting
                min={1} max={navigator.hardwareConcurrency || 8}
                defaultValue={settings.analysis.engine.threads}
                onChange={value => setSettings(draft => { draft.analysis.engine.threads = floor(clamp(value, 1, navigator.hardwareConcurrency || 8)); return draft; })}
                style={{ width: "180px" }}
            />
        </div>

        <div className={styles.setting}>
            <span data-tooltip-id="settings-engine-lines">{t("settings.engine.lines")}</span>
            <Tooltip id="settings-engine-lines" content={t("settings.engine.descriptions.lines")} delayShow={500} className={styles.settingDescription} />
            <NumberSetting
                min={1} max={5}
                defaultValue={settings.analysis.engine.lines}
                onChange={value => setSettings(draft => { draft.analysis.engine.lines = floor(clamp(value, 1, 5)); return draft; })}
                style={{ width: "180px" }}
            />
        </div>

        {settings.analysis.engine.lines < 2 && (
            <LogMessage theme="warn">{t("settings.engine.linesWarning")}</LogMessage>
        )}

        <div className={styles.setting}>
            <span data-tooltip-id="settings-engine-time-limit">{t("settings.engine.timeLimit")}</span>
            <Tooltip id="settings-engine-time-limit" content={t("settings.engine.descriptions.timeLimit")} delayShow={500} className={styles.settingDescription} />
            <div className={styles.subsetting}>
                <SwitchSetting
                    defaultChecked={settings.analysis.engine.timeLimitEnabled}
                    onChange={checked => setSettings(draft => { draft.analysis.engine.timeLimitEnabled = checked; return draft; })}
                />
                <NumberSetting
                    min={0.01}
                    defaultValue={settings.analysis.engine.timeLimit}
                    onChange={value => setSettings(draft => { draft.analysis.engine.timeLimit = floor(Math.max(0.01, value), 2); return draft; })}
                    style={{ width: "180px" }}
                />
            </div>
        </div>

        <div className={styles.setting}>
            <span data-tooltip-id="settings-engine-suggestion-arrows">{t("settings.engine.suggestionArrows.title")}</span>
            <Tooltip id="settings-engine-suggestion-arrows" delayShow={500} className={styles.settingDescription}>
                {t("settings.engine.descriptions.suggestionArrows.disabled")}<br/><br/>
                {t("settings.engine.descriptions.suggestionArrows.continuation")}<br/><br/>
                {t("settings.engine.descriptions.suggestionArrows.alternative")}
            </Tooltip>
            <DropdownSetting
                defaultValue={engineArrowsOptions.find(o => o.value === settings.analysis.engine.suggestionArrows)}
                options={engineArrowsOptions}
                onSelect={option => {
                    if (!option) return;
                    setSettings(draft => { draft.analysis.engine.suggestionArrows = option.value; return draft; });
                }}
                dropdownStyle={{ width: "220px" }}
            />
        </div>
    </>;
}

export default EngineOptionsArea;
