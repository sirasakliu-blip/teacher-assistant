import { Router, type IRouter } from "express";
import healthRouter from "./health";
import lineWebhookRouter from "./line-webhook";
import coursesRouter from "./courses";
import assignmentsRouter from "./assignments";
import schoolDriveRouter from "./school-drive";
import gradesRouter from "./grades";

const router: IRouter = Router();

router.use(healthRouter);
router.use(lineWebhookRouter);
router.use(coursesRouter);
router.use(assignmentsRouter);
router.use(schoolDriveRouter);
router.use(gradesRouter);

export default router;
