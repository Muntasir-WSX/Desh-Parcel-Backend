import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import validateRequest from '../../middlewares/validateRequest';
import { AssistantControllers } from './assistant.controller';
import { AssistantValidation } from './assistant.validation';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many assistant requests. Please try again later.',
  },
});

router.post(
  '/chat',
  chatLimiter,
  validateRequest(AssistantValidation.chatSchema),
  AssistantControllers.chat,
);
router.post(
  '/quote',
  validateRequest(AssistantValidation.quoteSchema),
  AssistantControllers.quote,
);
router.get('/coverage', AssistantControllers.coverage);
router.get('/item-rules', AssistantControllers.itemRules);
router.get(
  '/tracking/:trackingId',
  chatLimiter,
  validateRequest(AssistantValidation.trackingSchema),
  AssistantControllers.tracking,
);

export const AssistantRoutes = router;
