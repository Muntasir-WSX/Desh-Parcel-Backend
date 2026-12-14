import { PrismaClient } from '@prisma/client';
import type { tool as AiTool } from 'ai';
import { z } from 'zod';
import {
  loadAiSdk,
  loadOpenRouterProvider,
} from './assistantRuntime.cjs';
import {
  COVERAGE_DESTINATIONS,
  ITEM_RULES,
  findProhibitedItemCategory,
  resolveDistrictInfo,
} from '../../constants/coverageData';
import {
  calculateParcelDeliveryFee,
  type ParcelDeliveryQuote,
} from '../../utils/calculatePrice';

const prisma = new PrismaClient();

export type AssistantMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export class AssistantConfigurationError extends Error {}

const getOpenRouterModel = async () => {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelId = process.env.OPENROUTER_CHAT_MODEL;

  if (!apiKey || !modelId) {
    throw new AssistantConfigurationError(
      'OpenRouter API key and chat model must be configured.',
    );
  }

  const fallbackModels = (process.env.OPENROUTER_FALLBACK_CHAT_MODELS || '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  const { createOpenRouter } = await loadOpenRouterProvider();
  const openrouter = createOpenRouter({ apiKey });

  return openrouter(modelId, {
    ...(fallbackModels.length > 0
      ? { extraBody: { models: fallbackModels } }
      : {}),
  });
};

const getCoverage = (districtInput: string) => {
  const district = resolveDistrictInfo(districtInput);
  if (!district) return { found: false };

  return { found: true, ...district };
};

const getItemGuidance = (itemType: 'perishable' | 'fragile' | 'general') => ({
  itemType,
  maxWeightKg: ITEM_RULES.maxWeightKg,
  prohibitedItems: ITEM_RULES.prohibitedItems,
  packagingGuideline: ITEM_RULES.packagingGuidelines[itemType],
  acceptedItemCatalogueAvailable: false,
});

const getQuote = (
  pickupDistrict: string,
  deliveryDistrict: string,
  weight: number,
): ParcelDeliveryQuote =>
  calculateParcelDeliveryFee({ pickupDistrict, deliveryDistrict, weight });

const getSafeTrackingInfo = async (trackingId: string) => {
  const parcel = await prisma.parcel.findUnique({
    where: { trackingId, deletedAt: null },
    select: {
      trackingId: true,
      status: true,
      trackingLogs: {
        select: { status: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!parcel) return null;

  return {
    trackingId: parcel.trackingId,
    status: parcel.status,
    trackingEvents: parcel.trackingLogs,
  };
};

const getBookingDraft = (
  pickupDistrict: string,
  deliveryDistrict: string,
  category: string,
  weight: number,
) => {
  const prohibitedItem = findProhibitedItemCategory(category);
  if (prohibitedItem) {
    throw new Error(`This parcel category is prohibited: ${prohibitedItem}.`);
  }

  const quote = getQuote(pickupDistrict, deliveryDistrict, weight);

  return {
    action: 'PREFILL_PARCEL_FORM',
    fields: {
      pickupDistrict: quote.pickupDistrict,
      deliveryDistrict: quote.deliveryDistrict,
      category,
      weight: String(weight),
    },
    quote,
    requiresFullAddressesAndReceiverDetails: true,
  };
};

const getAssistantTools = (tool: typeof AiTool) => ({
  getDeliveryQuote: tool({
    description:
      'Calculate the authoritative DeshParcel delivery fee and estimated delivery time for two supported districts and a parcel weight.',
    inputSchema: z.object({
      pickupDistrict: z.string().trim().min(2).max(100),
      deliveryDistrict: z.string().trim().min(2).max(100),
      weight: z.number().min(0.1).max(ITEM_RULES.maxWeightKg),
    }),
    execute: async ({ pickupDistrict, deliveryDistrict, weight }) => {
      try {
        return { success: true, ...getQuote(pickupDistrict, deliveryDistrict, weight) };
      } catch (error) {
        return {
          success: false,
          message: error instanceof Error
            ? error.message
            : 'Could not calculate a delivery quote.',
        };
      }
    },
  }),
  getDistrictCoverage: tool({
    description:
      'Look up whether a district is covered, its division, division hub count, and the published delivery-time estimate.',
    inputSchema: z.object({
      district: z.string().trim().min(2).max(100),
    }),
    execute: async ({ district }) => getCoverage(district),
  }),
  getItemGuidance: tool({
    description:
      'Return packaging guidance and the prohibited-items list. This data does not certify that an item is accepted for shipping.',
    inputSchema: z.object({
      itemType: z.enum(['perishable', 'fragile', 'general']),
    }),
    execute: async ({ itemType }) => getItemGuidance(itemType),
  }),
  lookupParcelTracking: tool({
    description:
      'Look up a parcel by its tracking ID. Returns only tracking status and event dates, not customer names, phone numbers, or addresses.',
    inputSchema: z.object({
      trackingId: z.string().regex(/^DP-\d{6}$/),
    }),
    execute: async ({ trackingId }) => {
      const tracking = await getSafeTrackingInfo(trackingId);
      return tracking
        ? { found: true, ...tracking }
        : { found: false, message: 'No parcel was found for that tracking ID.' };
    },
  }),
  prepareBookingDraft: tool({
    description:
      'Prepare a non-persisted parcel-form draft only after the user clearly agrees to continue. Never create a parcel or initiate payment.',
    inputSchema: z.object({
      pickupDistrict: z.string().trim().min(2).max(100),
      deliveryDistrict: z.string().trim().min(2).max(100),
      category: z.string().trim().min(1).max(100),
      weight: z.number().min(0.1).max(ITEM_RULES.maxWeightKg),
    }),
    execute: async ({ pickupDistrict, deliveryDistrict, category, weight }) => {
      try {
        return getBookingDraft(
          pickupDistrict,
          deliveryDistrict,
          category,
          weight,
        );
      } catch (error) {
        return {
          error: error instanceof Error
            ? error.message
            : 'Could not prepare the booking draft.',
        };
      }
    },
  }),
});

export const compactAssistantHistory = (
  messages: AssistantMessage[],
): AssistantMessage[] => {
  const recentMessages: AssistantMessage[] = [];
  let historyCharacters = 0;

  for (const message of messages.slice(-6).reverse()) {
    if (historyCharacters + message.content.length > 2400) break;
    recentMessages.unshift(message);
    historyCharacters += message.content.length;
  }

  return recentMessages;
};

const chatWithAssistant = async (messages: AssistantMessage[]) => {
  const model = await getOpenRouterModel();
  const { generateText, isStepCount, tool } = await loadAiSdk();
  const result = await generateText({
    model,
    system: [
      'You are Anthony, DeshParcel support. Match the user’s language and answer in at most 3 short sentences.',
      'Use tools for fees, coverage, item rules, and tracking. Never invent fees or delivery times.',
      'Never promise an item is accepted. Explain known prohibited items; direct uncertain items to support.',
      'Prepare a non-persisted parcel draft only when explicitly requested. Never book or take payment.',
      'Tracking is limited to status and dates. Never request or reveal private contact or address data.',
    ].join('\n'),
    messages: compactAssistantHistory(messages),
    tools: getAssistantTools(tool),
    stopWhen: isStepCount(3),
    maxOutputTokens: 200,
    timeout: { totalMs: 30_000 },
  });

  const bookingDraft = result.toolResults.find(
    (toolResult) => toolResult.toolName === 'prepareBookingDraft',
  )?.output;

  return {
    reply: result.text,
    bookingDraft: bookingDraft ?? null,
  };
};

export const AssistantServices = {
  chatWithAssistant,
  getCoverage,
  getQuote,
  getTracking: getSafeTrackingInfo,
  getItemGuidance,
  getCoverageDestinations: () => COVERAGE_DESTINATIONS,
  getItemRules: () => ({
    maxWeightKg: ITEM_RULES.maxWeightKg,
    prohibitedItems: ITEM_RULES.prohibitedItems,
    packagingGuidelines: ITEM_RULES.packagingGuidelines,
    acceptedItemCatalogueAvailable: false,
  }),
};
