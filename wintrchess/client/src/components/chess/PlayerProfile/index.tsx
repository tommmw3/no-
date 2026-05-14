import React, { useState } from "react";

import PlayerProfileProps from "./PlayerProfileProps";
import * as styles from "./PlayerProfile.module.css";

import iconDefaultProfileImage from "@assets/img/defaultprofileimage.png";

function formatClock(clock: string): string {
    const parts = clock.split(":");
    if (parts.length === 3) {
        const h = parseInt(parts[0]);
        const m = parts[1];
        const s = parts[2];
        if (h > 0) return `${h}:${m}:${s}`;
        return `${parseInt(m)}:${s}`;
    }
    return clock;
}

function PlayerProfile({ profile, clock }: PlayerProfileProps) {
    const [ defaultImage, setDefaultImage ] = useState(false);

    return <div className={styles.wrapper}>
        {profile.image && <img 
            className={styles.profileImage} 
            src={defaultImage ? iconDefaultProfileImage : profile.image}
            onError={() => setDefaultImage(true)}
        />}

        <div className={styles.info}>
            <div className={styles.nameRow}>
                {profile.title && <span className={styles.title}>
                    {profile.title}
                </span>}

                <span className={styles.username}>
                    {profile.username || "?"}
                </span>

                {profile.rating != undefined && <span className={styles.rating}>
                    ({profile.rating})
                </span>}
            </div>
        </div>

        {clock && <div className={styles.clockBadge}>
            <span className={styles.clockIcon}>⏱</span>
            <span className={styles.clockTime}>{formatClock(clock)}</span>
        </div>}
    </div>;
}

export default PlayerProfile;
