import { Router, type IRouter } from "express";
import healthRouter from "./health";
import workflowsRouter from "./workflows";
import stepsRouter from "./steps";
import executionsRouter from "./executions";
import dashboardRouter from "./dashboard";

const router: IRouter = Router();

router.use(healthRouter);
router.use(workflowsRouter);
router.use(stepsRouter);
router.use(executionsRouter);
router.use(dashboardRouter);

export default router;
