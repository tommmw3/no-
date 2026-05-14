import { Router } from "express";
import { StatusCodes } from "http-status-codes";

const router = Router();

router.get("/lichess/explorer", async (req, res) => {
    try {
        const { fen } = req.query;

        if (!fen || typeof fen !== "string") {
            res.status(StatusCodes.BAD_REQUEST).json({ error: "fen required" });
            return;
        }

        const params = new URLSearchParams({
            action: "queryall",
            board: fen,
            json: "1"
        });

        const upstream = await fetch(
            `https://www.chessdb.cn/cdb.php?${params}`,
            {
                headers: {
                    "Accept": "application/json",
                    "User-Agent": "WintrChess/1.0"
                },
                signal: AbortSignal.timeout(8000)
            }
        );

        if (!upstream.ok) {
            res.status(upstream.status).json({ error: "ChessDB API error" });
            return;
        }

        const data = await upstream.json();
        res.json(data);
    } catch (err) {
        console.error("chess explorer proxy error", err);
        res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({ error: "Failed to reach opening database" });
    }
});

export default router;
