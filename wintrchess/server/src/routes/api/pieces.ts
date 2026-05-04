import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const VALID_PIECE_CODES = new Set([
    "wP", "wN", "wB", "wR", "wQ", "wK",
    "bP", "bN", "bB", "bR", "bQ", "bK"
]);

const VALID_EXTENSIONS = new Set([".svg", ".png", ".jpg", ".jpeg", ".webp"]);

const piecesDir = path.resolve(__dirname, "../../../../client/public/img/pieces/custom");

const router = Router();

router.get("/api/pieces/available", (_req, res) => {
    try {
        if (!fs.existsSync(piecesDir)) {
            return res.json({ pieces: [] });
        }

        const files = fs.readdirSync(piecesDir);
        const pieces = files
            .filter(f => {
                const ext = path.extname(f).toLowerCase();
                const code = path.basename(f, ext);
                return VALID_PIECE_CODES.has(code) && VALID_EXTENSIONS.has(ext);
            })
            .map(f => {
                const ext = path.extname(f).toLowerCase();
                return {
                    code: path.basename(f, ext),
                    url: `/img/pieces/custom/${f}`
                };
            });

        res.json({ pieces });
    } catch {
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    }
});

router.post("/api/pieces/upload", (req, res) => {
    const pieceCode = req.headers["x-piece-code"] as string;
    const contentType = req.headers["content-type"] || "";

    if (!pieceCode || !VALID_PIECE_CODES.has(pieceCode)) {
        return res.status(StatusCodes.BAD_REQUEST).json({
            error: "Invalid piece code. Must be one of: wP wN wB wR wQ wK bP bN bB bR bQ bK"
        });
    }

    let ext = ".png";
    if (contentType.includes("svg")) ext = ".svg";
    else if (contentType.includes("jpeg") || contentType.includes("jpg")) ext = ".jpg";
    else if (contentType.includes("webp")) ext = ".webp";

    fs.mkdirSync(piecesDir, { recursive: true });

    const filePath = path.join(piecesDir, `${pieceCode}${ext}`);

    const removeOldVersions = () => {
        for (const e of VALID_EXTENSIONS) {
            const old = path.join(piecesDir, `${pieceCode}${e}`);
            if (old !== filePath && fs.existsSync(old)) {
                try { fs.unlinkSync(old); } catch {}
            }
        }
    };

    removeOldVersions();

    const writeStream = fs.createWriteStream(filePath);

    req.pipe(writeStream);

    writeStream.on("finish", () => {
        res.json({ success: true, url: `/img/pieces/custom/${pieceCode}${ext}` });
    });

    writeStream.on("error", () => {
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    });

    req.on("error", () => {
        writeStream.destroy();
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    });
});

router.delete("/api/pieces/upload/:code", (req, res) => {
    const code = req.params.code;

    if (!VALID_PIECE_CODES.has(code)) {
        return res.sendStatus(StatusCodes.BAD_REQUEST);
    }

    let deleted = false;
    for (const ext of VALID_EXTENSIONS) {
        const filePath = path.join(piecesDir, `${code}${ext}`);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            deleted = true;
        }
    }

    res.json({ success: true, deleted });
});

export default router;
