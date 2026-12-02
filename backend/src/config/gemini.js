import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from './env.js';

let genAIClient = null;

if (env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0) {
  genAIClient = new GoogleGenerativeAI(env.GEMINI_API_KEY.trim());
} else {
  console.warn('⚠️  GEMINI_API_KEY is not set. Server will boot, but AI agent features remain disabled until configured.');
}

export function isGeminiConfigured() {
  return genAIClient !== null;
}

export function getGeminiModel(modelName = env.GEMINI_MODEL, config = {}) {
  if (!genAIClient) {
    return null;
  }
  return genAIClient.getGenerativeModel({
    model: modelName,
    ...config,
  });
}

export { genAIClient };
