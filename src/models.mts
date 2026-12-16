import { JarvisError } from "./jarvis-store.mjs";
import { EFFORT_ID, getModelCatalog, type ModelChoice } from "./core/models.mjs";
export * from "./core/models.mjs";
export { sessionModelState, switchSessionModel, type ModelState } from "./core/session-model.mjs";

/** Small, fast models first. Copilot chooses if none are available. */
export const PREFERRED_MODELS = ["claude-haiku-4.5", "claude-haiku-5.5", "gpt-5.4-mini", "gpt-5-mini"];

/**
 * Why `effort` can't go with `model`, or null. An effort needs a chosen model ("" leaves the
 * model to Copilot, so its efforts aren't known), and must be one that model lists. Without
 * a catalog only its spelling is checked; the runtime refuses what the model doesn't take.
 */
export function effortProblem(model: string, effort: string, catalog: ModelChoice[] | null): string | null {
    if (!effort) return null;
    if (!EFFORT_ID.test(effort)) return "Unknown reasoning effort.";
    if (!model) return "Choose a model before its reasoning effort; the Copilot default picks its own.";
    const entry = catalog?.find((m) => m.id === model);
    if (!entry) return null;
    if (!entry.efforts.length) return `${model} doesn't take a reasoning effort.`;
    if (!entry.efforts.includes(effort)) return `${model} takes ${entry.efforts.join(", ")}, not ${effort}.`;
    return null;
}

/** The effort to keep when the model changes: the same one when the new model takes it, else none. */
export function carriedEffort(model: string, effort: string, catalog: ModelChoice[] | null): string {
    if (!effort || !model) return "";
    const entry = catalog?.find((m) => m.id === model);
    return entry && entry.efforts.includes(effort) ? effort : "";
}

export interface ModelSelection {
    model: string;
    effort: string;
}

/** Omitted by older clients. An explicit empty model is a choice, not an instruction to inherit again. */
export async function chatSelection(value: unknown, catalog = getModelCatalog): Promise<ModelSelection | undefined> {
    if (value === undefined) return undefined;
    if (!value || typeof value !== "object" || !("model" in value) || typeof value.model !== "string"
        || !("effort" in value) || typeof value.effort !== "string") throw new JarvisError("Expected a model and reasoning effort.");
    const { model, effort } = value;
    if (model && (!/^[\w.:/-]{1,100}$/.test(model) || model === "auto")) throw new JarvisError("Unknown model.");
    const available = model ? await catalog().catch(() => null) : null;
    if (available && !available.some((m) => m.id === model)) throw new JarvisError(`${model} isn't available to your Copilot.`);
    const problem = effortProblem(model, effort, available);
    if (problem) throw new JarvisError(problem);
    return { model, effort };
}
