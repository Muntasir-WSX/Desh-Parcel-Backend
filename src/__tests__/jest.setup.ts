jest.mock('@openrouter/ai-sdk-provider', () => ({
  createOpenRouter: jest.fn(),
}));

jest.mock('ai', () => ({
  generateText: jest.fn(),
  isStepCount: jest.fn(),
  tool: jest.fn(),
}));
