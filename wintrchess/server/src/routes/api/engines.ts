import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const enginesDir = path.resolve(
    __dirname,
    "../../../../client/public/engines/custom"
);

fs.mkdirSync(enginesDir, { recursive: true });

const router = Router();

router.get("/api/engines/custom/list", (_req, res) => {
    try {
        const files = fs.readdirSync(enginesDir)
            .filter(f => f.endsWith(".js"))
            .map(f => ({
                name: f.replace(/\.js$/, ""),
                path: `custom/${f}`,
                size: fs.statSync(path.join(enginesDir, f)).size
            }));
        res.json({ engines: files });
    } catch {
        res.json({ engines: [] });
    }
});

router.post("/api/engines/upload", (req, res) => {
    const rawName = ((req.headers["x-filename"] as string) || "engine.js")
        .replace(/[^a-zA-Z0-9_\-.]/g, "_")
        .replace(/(?<!\.js)$/, "")
        .slice(0, 100);

    const safeName = rawName.endsWith(".js") ? rawName : rawName + ".js";
    const uniqueName = randomUUID().slice(0, 8) + "_" + safeName;
    const destPath = path.join(enginesDir, uniqueName);

    const MAX_SIZE = 50 * 1024 * 1024;
    let bytesReceived = 0;
    let aborted = false;

    const writeStream = fs.createWriteStream(destPath);

    req.on("data", (chunk: Buffer) => {
        bytesReceived += chunk.length;
        if (bytesReceived > MAX_SIZE) {
            aborted = true;
            req.destroy();
            writeStream.destroy();
            try { fs.unlinkSync(destPath); } catch {}
            if (!res.headersSent) {
                res.status(StatusCodes.REQUEST_TOO_LONG).json({
                    error: "Engine file too large. Maximum size is 50 MB."
                });
            }
        }
    });

    req.pipe(writeStream);

    writeStream.on("finish", () => {
        if (aborted) return;
        if (!safeName.endsWith(".js")) {
            try { fs.unlinkSync(destPath); } catch {}
            return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
                error: "Only .js engine worker files are supported."
            });
        }
        res.json({
            success: true,
            name: uniqueName.replace(/\.js$/, ""),
            path: `custom/${uniqueName}`,
            filename: uniqueName
        });
    });

    writeStream.on("error", () => {
        try { fs.unlinkSync(destPath); } catch {}
        if (!res.headersSent) res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    });

    req.on("error", () => {
        writeStream.destroy();
        try { fs.unlinkSync(destPath); } catch {}
        if (!res.headersSent) res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    });
});

router.delete("/api/engines/custom/:filename", (req, res) => {
    try {
        const safeName = path.basename(req.params.filename);
        const filePath = path.join(enginesDir, safeName);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
        res.json({ success: true });
    } catch {
        res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
    }
});

export default router;
