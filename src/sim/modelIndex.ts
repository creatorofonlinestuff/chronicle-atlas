import {
  MODEL_BY_ID,
  MODEL_REGISTRY,
  evaluateModels,
  fmtModel,
  type ModelContext,
  type ModelMeta,
  type ModelResult,
} from './models';
import { ADVANCED_MODEL_BY_ID, ADVANCED_MODELS, evaluateAdvancedModels } from './models4';

export const ALL_MODELS: ModelMeta[] = [...MODEL_REGISTRY, ...ADVANCED_MODELS];

export const MODEL_BY_ID_ALL: Record<string, ModelMeta> = {
  ...MODEL_BY_ID,
  ...ADVANCED_MODEL_BY_ID,
};

export { fmtModel };
export type { ModelContext, ModelMeta, ModelResult };

export function evaluateAllModels(ctx: ModelContext): ModelResult[] {
  return [...evaluateModels(ctx), ...evaluateAdvancedModels(ctx)];
}
