import { Router } from "express";

import publicApiRouter from "./public";
import accountRouter from "./account";
import analyseRouter from "./analysis/analyse";
import archiveRouter from "./analysis/archive";
import piecesRouter from "./pieces";
import databaseRouter from "./database";
import enginesRouter from "./engines";

const router = Router();

router.use("/api",
    publicApiRouter,
    accountRouter,
    analyseRouter,
    archiveRouter,
    piecesRouter,
    databaseRouter,
    enginesRouter
);

export default router;
