import app from '../app';
import request from 'supertest';
import {
  AssistantServices,
  compactAssistantHistory,
} from '../app/modules/Assistant/assistant.service';
import { findProhibitedItemCategory } from '../app/constants/coverageData';

describe('Assistant support endpoints', () => {
  it('returns coverage data without hub staff contact details', async () => {
    const response = await request(app).get('/api/v1/assistant/coverage');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(8);
    expect(response.body.data.flatMap((division: { districts: string[] }) => division.districts))
      .toHaveLength(64);
    expect(JSON.stringify(response.body)).not.toMatch(/manager|phone|email/i);
  });

  it('returns a server-calculated quote for supported districts', async () => {
    const response = await request(app)
      .post('/api/v1/assistant/quote')
      .send({
        pickupDistrict: 'Barishal',
        deliveryDistrict: 'razshahi',
        weight: 10,
      });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      pickupDistrict: 'Barishal',
      deliveryDistrict: 'Rajshahi',
      totalFee: 260,
      estimatedDelivery: '48 Hours',
    });
  });

  it('rejects unsupported districts and malformed chat requests before calling OpenRouter', async () => {
    const quoteResponse = await request(app)
      .post('/api/v1/assistant/quote')
      .send({
        pickupDistrict: 'Unknown Place',
        deliveryDistrict: 'Dhaka',
        weight: 1,
      });
    const chatResponse = await request(app)
      .post('/api/v1/assistant/chat')
      .send({ message: ' ' });

    expect(quoteResponse.status).toBe(400);
    expect(chatResponse.status).toBe(400);
  });

  it('fails clearly when OpenRouter server configuration is missing', async () => {
    const originalApiKey = process.env.OPENROUTER_API_KEY;
    const originalModel = process.env.OPENROUTER_CHAT_MODEL;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_CHAT_MODEL;

    try {
      const response = await request(app)
        .post('/api/v1/assistant/chat')
        .send({ message: 'Hello' });

      expect(response.status).toBe(503);
      expect(response.body.error).toBe('The assistant is not configured.');
    } finally {
      if (originalApiKey === undefined) {
        delete process.env.OPENROUTER_API_KEY;
      } else {
        process.env.OPENROUTER_API_KEY = originalApiKey;
      }

      if (originalModel === undefined) {
        delete process.env.OPENROUTER_CHAT_MODEL;
      } else {
        process.env.OPENROUTER_CHAT_MODEL = originalModel;
      }
    }
  });

  it('rejects malformed tracking IDs before querying parcel data', async () => {
    const response = await request(app)
      .get('/api/v1/assistant/tracking/not-a-tracking-id');

    expect(response.status).toBe(400);
  });

  it('keeps invalid district tool results small', () => {
    expect(AssistantServices.getCoverage('Unknown Place')).toEqual({ found: false });
  });

  it('rejects prohibited item categories while leaving other categories undecided', () => {
    expect(findProhibitedItemCategory('Illegal narcotics')).toBe('Illegal drugs & narcotics');
    expect(findProhibitedItemCategory('Live dog')).toBe('Live animals');
    expect(findProhibitedItemCategory('বিস্ফোরক')).toBe(
      'Explosives, fireworks, flammable liquids/gases',
    );
    expect(findProhibitedItemCategory('Clothing')).toBeNull();
  });

  it('rejects chat histories over the compact context budget', async () => {
    const response = await request(app)
      .post('/api/v1/assistant/chat')
      .send({
        messages: [
          { role: 'user', content: 'a'.repeat(800) },
          { role: 'assistant', content: 'b'.repeat(800) },
          { role: 'user', content: 'c'.repeat(800) },
          { role: 'assistant', content: 'd'.repeat(800) },
          { role: 'user', content: 'e'.repeat(800) },
          { role: 'user', content: 'f'.repeat(800) },
        ],
      });

    expect(response.status).toBe(400);
  });

  it('keeps only the newest messages within the model input budget', () => {
    const messages = ['a', 'b', 'c', 'd', 'e', 'f'].map((letter) => ({
      role: 'user' as const,
      content: letter.repeat(800),
    }));

    const compacted = compactAssistantHistory(messages);

    expect(compacted).toEqual(messages.slice(3));
  });
});
