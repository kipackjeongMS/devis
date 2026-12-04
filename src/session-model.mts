import type { CopilotSession } from "@github/copilot-sdk";

export interface ModelState {
    model: string | null;
    effort: string | null;
}

type ModelRpc = { rpc: { model: Pick<CopilotSession["rpc"]["model"], "getCurrent" | "switchTo"> } };

/** Reading the running model is best-effort; never substitute the requested model for an unknown one. */
export async function sessionModelState(session: ModelRpc): Promise<ModelState> {
    try {
        const current = await session.rpc.model.getCurrent();
        return { model: current.modelId || null, effort: current.reasoningEffort || null };
    } catch {
        return { model: null, effort: null };
    }
}

/** Switch without discarding history. The runtime can defer a busy session's switch until its turn ends. */
export async function switchSessionModel(session: ModelRpc, model: string, effort: string): Promise<{ deferred: boolean }> {
    const result = await session.rpc.model.switchTo({ modelId: model, reasoningEffort: effort || null, deferIfModelChangeQueued: true });
    return { deferred: !!result?.deferred };
}
