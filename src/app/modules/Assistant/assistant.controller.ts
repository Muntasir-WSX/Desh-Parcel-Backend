import { Request, Response } from 'express';
import { AssistantConfigurationError, AssistantServices } from './assistant.service';
import sendResponse from '../../utils/sendResponse';

const chat = async (req: Request, res: Response): Promise<void> => {
  try {
    const messages = req.body.messages || [
      { role: 'user' as const, content: req.body.message },
    ];
    const result = await AssistantServices.chatWithAssistant(messages);
    if (!result.reply.trim()) {
      res.status(502).json({
        success: false,
        error: 'The assistant returned an empty reply. Please try again.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      reply: result.reply,
      ...(result.bookingDraft ? { bookingDraft: result.bookingDraft } : {}),
    });
  } catch (error) {
    const statusCode = error instanceof AssistantConfigurationError ? 503 : 502;
    console.error(
      'Assistant request failed:',
      error instanceof AssistantConfigurationError ? 'configuration error' : 'provider error',
    );
    res.status(statusCode).json({
      success: false,
      error: statusCode === 503
        ? 'The assistant is not configured.'
        : 'The assistant is temporarily unavailable. Please try again.',
    });
  }
};

const quote = (req: Request, res: Response): void => {
  try {
    const result = AssistantServices.getQuote(
      req.body.pickupDistrict,
      req.body.deliveryDistrict,
      req.body.weight,
    );
    sendResponse(res, {
      success: true,
      statusCode: 200,
      message: 'Delivery quote calculated successfully.',
      data: result,
    });
  } catch (error) {
    sendResponse(res, {
      success: false,
      statusCode: 400,
      message: error instanceof Error ? error.message : 'Could not calculate a delivery quote.',
    });
  }
};

const coverage = (_req: Request, res: Response): void => {
  sendResponse(res, {
    success: true,
    statusCode: 200,
    message: 'Coverage information fetched successfully.',
    data: AssistantServices.getCoverageDestinations(),
  });
};

const itemRules = (_req: Request, res: Response): void => {
  sendResponse(res, {
    success: true,
    statusCode: 200,
    message: 'Parcel item and packaging rules fetched successfully.',
    data: AssistantServices.getItemRules(),
  });
};

const tracking = async (req: Request, res: Response): Promise<void> => {
  try {
    const trackingId = Array.isArray(req.params.trackingId)
      ? req.params.trackingId[0]
      : req.params.trackingId;
    const result = await AssistantServices.getTracking(trackingId);
    if (!result) {
      sendResponse(res, {
        success: false,
        statusCode: 404,
        message: 'Tracking ID not found.',
      });
      return;
    }

    sendResponse(res, {
      success: true,
      statusCode: 200,
      message: 'Parcel tracking fetched successfully.',
      data: result,
    });
  } catch (error) {
    console.error(
      'Assistant tracking lookup failed:',
      error instanceof Error ? error.name : 'UnknownError',
    );
    sendResponse(res, {
      success: false,
      statusCode: 500,
      message: 'Could not fetch parcel tracking.',
    });
  }
};

export const AssistantControllers = { chat, quote, coverage, itemRules, tracking };
