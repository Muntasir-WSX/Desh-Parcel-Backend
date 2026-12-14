import { z } from 'zod';

const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(1500),
});

const chatSchema = z.object({
  body: z.object({
    message: z.string().trim().min(1).max(1500).optional(),
    messages: z.array(chatMessageSchema).min(1).max(10).optional(),
  }).superRefine((body, context) => {
    if (!body.message && !body.messages?.length) {
      context.addIssue({
        code: 'custom',
        message: 'A message or conversation history is required.',
      });
    }

    if (
      body.messages?.length &&
      body.messages[body.messages.length - 1].role !== 'user'
    ) {
      context.addIssue({
        code: 'custom',
        message: 'The latest conversation message must be from the user.',
        path: ['messages'],
      });
    }
  }),
});

const quoteSchema = z.object({
  body: z.object({
    pickupDistrict: z.string().trim().min(2).max(100),
    deliveryDistrict: z.string().trim().min(2).max(100),
    weight: z.coerce.number().min(0.1).max(50),
  }),
});

const trackingSchema = z.object({
  params: z.object({
    trackingId: z.string().regex(/^DP-\d{6}$/, 'A valid tracking ID is required.'),
  }),
});

export const AssistantValidation = {
  chatSchema,
  quoteSchema,
  trackingSchema,
};
