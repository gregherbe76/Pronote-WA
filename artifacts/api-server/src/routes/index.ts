import { Router, type IRouter } from "express";
import healthRouter from "./health";
import workflowsRouter from "./workflows";
import stepsRouter from "./steps";
import executionsRouter from "./executions";
import dashboardRouter from "./dashboard";
import messagingRouter from "./messaging";

const router: IRouter = Router();

router.use(healthRouter);
router.use(workflowsRouter);
router.use(stepsRouter);
router.use(executionsRouter);
router.use(dashboardRouter);
router.use(messagingRouter);

export default router;
