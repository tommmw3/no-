import { Router } from "express";

import publicApiRouter from "./public";
import accountRouter from "./account";
import analyseRouter from "./analysis/analyse";
import archiveRouter from "./analysis/archive";
import piecesRouter from "./pieces";
import databaseRouter from "./database";
import enginesRouter from "./engines";
import lichessRouter from "./lichess";

const router = Router();

router.use("/api",
    publicApiRouter,
    accountRouter,
    analyseRouter,
    archiveRouter,
    piecesRouter,
    databaseRouter,
    enginesRouter,
    lichessRouter
);

export default router;
