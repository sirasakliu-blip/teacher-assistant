import { Router, type Request, type Response } from "express";
// @ts-ignore
import handler from "../../../../api/line-webhook.js";

const router = Router();

router.all("/line-webhook", async (req: Request, res: Response) => {
  try {
    await handler(req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : "LINE webhook handler failed";
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

export default router;