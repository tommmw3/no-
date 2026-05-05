import { EngineLine } from "shared/types/game/position/EngineLine";
import EngineVersion from "shared/constants/EngineVersion";
import Engine from "./engine";

/**
 * CombinedEngine runs Stockfish 17 Lite and Stockfish 17 Full simultaneously.
 * It merges evaluation lines from both, prioritising the deeper (Full) result
 * while using the Lite result for fast initial feedback.
 */
class CombinedEngine {
    private engineLite: Engine;
    private engineFull: Engine;
    private terminateFlag = false;

    constructor() {
        this.engineLite = new Engine(EngineVersion.STOCKFISH_17_LITE);
        this.engineFull = new Engine(EngineVersion.STOCKFISH_17);
    }

    terminate() {
        this.terminateFlag = true;
        this.engineLite.terminate();
        this.engineFull.terminate();
    }

    setOption(option: string, value: string) {
        this.engineLite.setOption(option, value);
        this.engineFull.setOption(option, value);
        return this;
    }

    setLineCount(lines: number) {
        this.engineLite.setLineCount(lines);
        this.engineFull.setLineCount(lines);
        return this;
    }

    setThreadCount(threads: number) {
        const liteThreads = Math.max(1, Math.floor(threads / 2));
        const fullThreads = Math.max(1, Math.ceil(threads / 2));
        this.engineLite.setThreadCount(liteThreads);
        this.engineFull.setThreadCount(fullThreads);
        return this;
    }

    setPosition(fen: string, uciMoves?: string[]) {
        this.engineLite.setPosition(fen, uciMoves);
        this.engineFull.setPosition(fen, uciMoves);
        return this;
    }

    async evaluate(options: {
        depth: number;
        timeLimit?: number;
        onEngineLine?: (line: EngineLine) => void;
    }): Promise<EngineLine[]> {
        const liteDepth = Math.max(10, Math.round(options.depth * 0.6));
        const fullDepth = options.depth;

        let liteLines: EngineLine[] = [];
        let fullLines: EngineLine[] = [];

        const litePromise = this.engineLite.evaluate({
            depth: liteDepth,
            timeLimit: options.timeLimit,
            onEngineLine: line => {
                options.onEngineLine?.(line);
            }
        }).then(lines => { liteLines = lines; }).catch(() => {});

        const fullPromise = this.engineFull.evaluate({
            depth: fullDepth,
            timeLimit: options.timeLimit,
            onEngineLine: line => {
                options.onEngineLine?.(line);
            }
        }).then(lines => { fullLines = lines; }).catch(() => {});

        await Promise.all([litePromise, fullPromise]);

        return fullLines.length > 0 ? fullLines : liteLines;
    }

    async stopEvaluation(): Promise<void> {
        await Promise.all([
            this.engineLite.stopEvaluation(),
            this.engineFull.stopEvaluation()
        ]);
    }
}

export default CombinedEngine;
