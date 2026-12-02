import { AppError } from '../../middleware/errorHandler.js';
import { tournamentTools } from './tools/tournamentTools.js';
import { operationsTools } from './tools/operationsTools.js';
import { governanceTools } from './tools/governanceTools.js';
import { evoqTools } from './tools/evoqTools.js';

const ALL_TOOLS = [...tournamentTools, ...operationsTools, ...governanceTools, ...evoqTools];

export const TOOL_REGISTRY = new Map(ALL_TOOLS.map((tool) => [tool.name, tool]));

export function getTool(toolName) {
  return TOOL_REGISTRY.get(toolName) || null;
}

export function listTools() {
  return ALL_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    riskLevel: t.riskLevel,
  }));
}

export function getGeminiToolDeclarations() {
  return ALL_TOOLS.map((t) => t.geminiDeclaration);
}

/**
 * Validates tool existence and Zod schema before executing.
 * Rejects any unregistered tool name or invalid arguments immediately.
 */
export async function executeTool(toolName, rawArgs = {}, context = {}) {
  const tool = TOOL_REGISTRY.get(toolName);
  if (!tool) {
    throw new AppError(
      403,
      'UNREGISTERED_TOOL',
      `Tool "${toolName}" is not in the bounded 16-tool allowlist.`
    );
  }

  const parsed = tool.zodSchema.safeParse(rawArgs);
  if (!parsed.success) {
    throw new AppError(
      400,
      'INVALID_TOOL_ARGS',
      `Invalid arguments for tool "${toolName}"`,
      parsed.error.flatten().fieldErrors
    );
  }

  return tool.execute(parsed.data, context);
}
