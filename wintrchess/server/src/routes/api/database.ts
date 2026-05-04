import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import fs from "fs";
import path from "path";
import readline from "readline";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import mongoose, { Schema, Document } from "mongoose";

import Collection from "@/constants/Collection";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, "../../../../server/uploads");

const dbSchema = new Schema({
    name: String,
    filename: String,
    gameCount: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now }
});

const gameSchema = new Schema({
    databaseId: { type: Schema.Types.ObjectId, index: true },
    index: Number,
    white: String,
    black: String,
    event: String,
    date: String,
    result: String,
    pgn: String
});

gameSchema.index({ databaseId: 1, index: 1 });
gameSchema.index({ databaseId: 1, white: "text", black: "text", event: "text" });

const DbModel = mongoose.models[Collection.DATABASES]
    || mongoose.model(Collection.DATABASES, dbSchema, Collection.DATABASES);

const GameModel = mongoose.models[Collection.DATABASE_GAMES]
    || mongoose.model(Collection.DATABASE_GAMES, gameSchema, Collection.DATABASE_GAMES);

const router = Router();

router.get("/api/database/list", async (_req, res) => {
    try {
        const dbs = await DbModel.find({}, { name: 1, gameCount: 1, uploadedAt: 1 })
            .sort({ uploadedAt: -1 })
            .limit(50)
            .lean();
        res.json({ databases: dbs });
    } catch {
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    }
});

router.get("/api/database/:id/games", async (req, res) => {
    try {
        const skip = parseInt(req.query.skip as string) || 0;
        const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
        const search = (req.query.search as string || "").trim();

        const query: Record<string, unknown> = { databaseId: new mongoose.Types.ObjectId(req.params.id) };

        if (search) {
            const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            query["$or"] = [
                { white: re },
                { black: re },
                { event: re }
            ];
        }

        const [games, total] = await Promise.all([
            GameModel.find(query, { pgn: 0 })
                .sort({ index: 1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            GameModel.countDocuments(query)
        ]);

        res.json({ games, total, skip, limit });
    } catch (err) {
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    }
});

router.get("/api/database/:id/game/:index", async (req, res) => {
    try {
        const game = await GameModel.findOne({
            databaseId: new mongoose.Types.ObjectId(req.params.id),
            index: parseInt(req.params.index)
        }, { pgn: 1 }).lean() as { pgn?: string } | null;

        if (!game) return res.sendStatus(StatusCodes.NOT_FOUND);

        res.json({ pgn: game.pgn || "" });
    } catch {
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    }
});

router.delete("/api/database/:id", async (req, res) => {
    try {
        const id = new mongoose.Types.ObjectId(req.params.id);
        await Promise.all([
            DbModel.deleteOne({ _id: id }),
            GameModel.deleteMany({ databaseId: id })
        ]);
        res.json({ success: true });
    } catch {
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    }
});

router.post("/api/database/upload", async (req, res) => {
    const filename = (req.headers["x-filename"] as string) || "database.pgn";
    const dbName = ((req.headers["x-dbname"] as string) || filename.replace(/\.pgn$/i, "")).slice(0, 100);
    const tempId = randomUUID();
    const tempPath = path.join(uploadsDir, `${tempId}.pgn`);

    fs.mkdirSync(uploadsDir, { recursive: true });

    const writeStream = fs.createWriteStream(tempPath);

    req.pipe(writeStream);

    req.on("error", () => {
        writeStream.destroy();
        try { fs.unlinkSync(tempPath); } catch {}
        if (!res.headersSent) res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    });

    writeStream.on("error", () => {
        try { fs.unlinkSync(tempPath); } catch {}
        if (!res.headersSent) res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    });

    writeStream.on("finish", async () => {
        try {
            const dbDoc = await DbModel.create({ name: dbName, filename });
            const dbId = dbDoc._id;

            const gameCount = await streamParsePgn(tempPath, dbId.toString());

            await DbModel.updateOne({ _id: dbId }, { gameCount });

            try { fs.unlinkSync(tempPath); } catch {}

            res.json({ success: true, id: dbId.toString(), gameCount });
        } catch (err) {
            try { fs.unlinkSync(tempPath); } catch {}
            if (!res.headersSent) res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
        }
    });
});

async function streamParsePgn(filePath: string, dbId: string): Promise<number> {
    return new Promise((resolve, reject) => {
        const rl = readline.createInterface({
            input: fs.createReadStream(filePath, { encoding: "utf8" }),
            crlfDelay: Infinity
        });

        let currentPgn = "";
        let headers: Record<string, string> = {};
        let inMoves = false;
        let gameIndex = 0;
        const batchSize = 200;
        const batch: object[] = [];

        const dbObjectId = new mongoose.Types.ObjectId(dbId);

        async function flushBatch() {
            if (batch.length === 0) return;
            await GameModel.insertMany(batch, { ordered: false });
            batch.length = 0;
        }

        function parseHeader(line: string) {
            const match = line.match(/^\[(\w+)\s+"(.*)"\]$/);
            if (match) headers[match[1]] = match[2];
        }

        rl.on("line", (line) => {
            const trimmed = line.trim();

            if (trimmed.startsWith("[")) {
                if (inMoves && currentPgn) {
                    batch.push({
                        databaseId: dbObjectId,
                        index: gameIndex++,
                        white: headers["White"] || "?",
                        black: headers["Black"] || "?",
                        event: headers["Event"] || "?",
                        date: headers["Date"] || "?",
                        result: headers["Result"] || "*",
                        pgn: currentPgn.trim()
                    });

                    if (batch.length >= batchSize) {
                        rl.pause();
                        flushBatch().then(() => rl.resume()).catch(reject);
                    }

                    currentPgn = "";
                    headers = {};
                    inMoves = false;
                }

                parseHeader(trimmed);
                currentPgn += line + "\n";
            } else if (trimmed === "") {
                if (!inMoves && Object.keys(headers).length > 0) {
                    inMoves = true;
                }
                currentPgn += "\n";
            } else {
                inMoves = true;
                currentPgn += line + "\n";
            }
        });

        rl.on("close", async () => {
            if (currentPgn.trim()) {
                batch.push({
                    databaseId: dbObjectId,
                    index: gameIndex++,
                    white: headers["White"] || "?",
                    black: headers["Black"] || "?",
                    event: headers["Event"] || "?",
                    date: headers["Date"] || "?",
                    result: headers["Result"] || "*",
                    pgn: currentPgn.trim()
                });
            }

            try {
                await flushBatch();
                resolve(gameIndex);
            } catch (err) {
                reject(err);
            }
        });

        rl.on("error", reject);
    });
}

export default router;
