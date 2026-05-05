import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import fs from "fs";
import path from "path";
import readline from "readline";
import zlib from "zlib";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import mongoose, { Schema } from "mongoose";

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
    } catch {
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

/**
 * Detect file format from magic bytes and filename, then route to the right
 * parser. Supported: .pgn (plain text), .pgn.gz / .gz (gzip), .zip / .cbv
 * (ZIP archive — extracts any .pgn files found inside).
 */
const UPLOAD_MAX_BYTES = 512 * 1024 * 1024; // 512 MB
const PROCESS_TIMEOUT_MS = 8 * 60 * 1000;  // 8 minutes

router.post("/api/database/upload", (req, res) => {
    const filename = (req.headers["x-filename"] as string) || "database.pgn";
    const dbName = (
        (req.headers["x-dbname"] as string) || filename
    )
        .replace(/\.(pgn\.gz|pgn|gz|zip|cbv)$/i, "")
        .slice(0, 100);

    const tempId = randomUUID();
    const tempRaw = path.join(uploadsDir, `${tempId}.raw`);

    fs.mkdirSync(uploadsDir, { recursive: true });

    // Kick off a global processing timeout so the client never hangs forever
    let responded = false;
    function safeRespond(fn: () => void) {
        if (!responded && !res.headersSent) {
            responded = true;
            fn();
        }
    }

    const processTimer = setTimeout(() => {
        cleanup();
        safeRespond(() => res.status(StatusCodes.GATEWAY_TIMEOUT).json({
            error: "Processing timed out. The file may be too large or corrupted. " +
                   "Try splitting large databases into smaller PGN files."
        }));
    }, PROCESS_TIMEOUT_MS);

    let bytesReceived = 0;
    let aborted = false;

    function cleanup() {
        clearTimeout(processTimer);
        try { fs.unlinkSync(tempRaw); } catch {}
    }

    req.on("data", (chunk: Buffer) => {
        bytesReceived += chunk.length;
        if (bytesReceived > UPLOAD_MAX_BYTES && !aborted) {
            aborted = true;
            req.destroy();
            cleanup();
            safeRespond(() => res.status(StatusCodes.REQUEST_TOO_LONG).json({
                error: `File too large. Maximum upload size is ${Math.round(UPLOAD_MAX_BYTES / 1024 / 1024)} MB. ` +
                       "Please split your database into smaller PGN files."
            }));
        }
    });

    const writeStream = fs.createWriteStream(tempRaw);
    req.pipe(writeStream);

    req.on("error", () => {
        if (aborted) return;
        writeStream.destroy();
        cleanup();
        safeRespond(() => res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR));
    });

    writeStream.on("error", () => {
        cleanup();
        safeRespond(() => res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR));
    });

    writeStream.on("finish", async () => {
        if (aborted) return;
        try {
            const pgnPath = await extractToPgn(tempRaw, filename, tempId);

            if (!pgnPath) {
                clearTimeout(processTimer);
                try { fs.unlinkSync(tempRaw); } catch {}
                safeRespond(() => res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
                    error: filename.toLowerCase().endsWith(".cbv")
                        ? "CBV files use ChessBase's proprietary binary format and cannot be read directly. " +
                          "Please open the file in ChessBase and export it as PGN (File → Export → PGN), " +
                          "then upload the .pgn file here."
                        : "No PGN content found in this file. Supported formats: .pgn, .pgn.gz, .zip (containing .pgn files)."
                }));
                return;
            }

            const dbDoc = await DbModel.create({ name: dbName, filename });
            const dbId = dbDoc._id;

            const gameCount = await streamParsePgn(pgnPath, dbId.toString());

            await DbModel.updateOne({ _id: dbId }, { gameCount });

            clearTimeout(processTimer);
            try { fs.unlinkSync(tempRaw); } catch {}
            try { if (pgnPath !== tempRaw) fs.unlinkSync(pgnPath); } catch {}

            safeRespond(() => res.json({ success: true, id: dbId.toString(), gameCount }));
        } catch (err) {
            clearTimeout(processTimer);
            try { fs.unlinkSync(tempRaw); } catch {}
            safeRespond(() => res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR));
        }
    });
});

/**
 * Read the first 4 bytes (magic bytes) to detect format.
 * Returns the format string or "unknown".
 */
async function detectFormat(filePath: string, filename: string): Promise<"pgn" | "gzip" | "zip" | "unknown"> {
    const nameLower = filename.toLowerCase();

    // Read magic bytes
    let magic: Buffer;
    try {
        const fd = fs.openSync(filePath, "r");
        magic = Buffer.alloc(4);
        fs.readSync(fd, magic, 0, 4, 0);
        fs.closeSync(fd);
    } catch {
        return "unknown";
    }

    // ZIP magic: PK\x03\x04
    if (magic[0] === 0x50 && magic[1] === 0x4B && magic[2] === 0x03 && magic[3] === 0x04) {
        return "zip";
    }

    // Gzip magic: \x1f\x8b
    if (magic[0] === 0x1F && magic[1] === 0x8B) {
        return "gzip";
    }

    // If content starts with [ or whitespace, treat as PGN text
    if (magic[0] === 0x5B || magic[0] === 0x0A || magic[0] === 0x0D || magic[0] === 0x20) {
        return "pgn";
    }

    // Fallback: use extension
    if (nameLower.endsWith(".pgn")) return "pgn";
    if (nameLower.endsWith(".gz")) return "gzip";
    if (nameLower.endsWith(".zip") || nameLower.endsWith(".cbv")) return "zip";

    // Last resort: assume PGN
    return "pgn";
}

/**
 * Extract raw uploaded file to a PGN temp file. Returns path to PGN file
 * or null if extraction failed / no PGN content found.
 */
async function extractToPgn(rawPath: string, filename: string, tempId: string): Promise<string | null> {
    const format = await detectFormat(rawPath, filename);

    if (format === "pgn") {
        return rawPath;
    }

    if (format === "gzip") {
        const pgnPath = path.join(uploadsDir, `${tempId}.pgn`);
        await decompressGzip(rawPath, pgnPath);
        return pgnPath;
    }

    if (format === "zip") {
        const pgnPath = await extractPgnFromZip(rawPath, tempId);
        return pgnPath;
    }

    return null;
}

function decompressGzip(inputPath: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const src = fs.createReadStream(inputPath);
        const gunzip = zlib.createGunzip();
        const dest = fs.createWriteStream(outputPath);

        src.pipe(gunzip).pipe(dest);
        dest.on("finish", resolve);
        dest.on("error", reject);
        gunzip.on("error", reject);
        src.on("error", reject);
    });
}

/**
 * Minimal ZIP reader: finds and extracts .pgn files from a ZIP archive.
 * ZIP end-of-central-directory record starts at offset -22 from EOF.
 * This implementation handles common ZIP files without zip64 extensions.
 */
async function extractPgnFromZip(zipPath: string, tempId: string): Promise<string | null> {
    try {
        const buf = fs.readFileSync(zipPath);
        const sig = Buffer.from([0x50, 0x4B, 0x03, 0x04]);

        // Walk through local file headers to find .pgn entries
        const pgnChunks: Buffer[] = [];
        let offset = 0;

        while (offset + 30 < buf.length) {
            if (buf[offset] !== 0x50 || buf[offset + 1] !== 0x4B ||
                buf[offset + 2] !== 0x03 || buf[offset + 3] !== 0x04) {
                offset++;
                continue;
            }

            const compression = buf.readUInt16LE(offset + 8);
            const compressedSize = buf.readUInt32LE(offset + 18);
            const uncompressedSize = buf.readUInt32LE(offset + 22);
            const filenameLen = buf.readUInt16LE(offset + 26);
            const extraLen = buf.readUInt16LE(offset + 28);
            const entryFilename = buf.slice(offset + 30, offset + 30 + filenameLen).toString("utf8");
            const dataOffset = offset + 30 + filenameLen + extraLen;

            if (entryFilename.toLowerCase().endsWith(".pgn") && compressedSize > 0) {
                const compressed = buf.slice(dataOffset, dataOffset + compressedSize);

                if (compression === 0) {
                    // Stored (no compression)
                    pgnChunks.push(compressed);
                } else if (compression === 8) {
                    // Deflate
                    try {
                        const inflated = zlib.inflateRawSync(compressed);
                        pgnChunks.push(inflated);
                    } catch {
                        // skip this entry
                    }
                }
            }

            offset = dataOffset + compressedSize;
        }

        if (pgnChunks.length === 0) {
            return null;
        }

        const pgnPath = path.join(uploadsDir, `${tempId}.pgn`);
        const combined = Buffer.concat(pgnChunks);
        fs.writeFileSync(pgnPath, combined);
        return pgnPath;
    } catch {
        return null;
    }
}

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
