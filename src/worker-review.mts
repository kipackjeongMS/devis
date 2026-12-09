export const REVIEW_TOOL = "review_with_user";
export const REVIEW_RESULT = "Review result: ";
export type Review = { kind: "teams"; recipient: string; body: string } | { kind: "proposal"; body: string };
export interface ReviewReceipt { review: Review; content: string }

const GUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const UPN = /^[\w.'!#$%&+-]+@[\w-]+(?:\.[\w-]+)+$/;

/** Encode the approved text at delivery only. Teams can flatten raw newlines in text bodies. */
export function teamsMessageBody(body: string): { content: string; contentType: "text" | "html" } {
    if (!/[\r\n]/.test(body)) return { content: body, contentType: "text" };
    const lines = body.split(/\r\n|\r|\n/).map(line => line
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/^ +| +$| {2,}/g, spaces => "\u00a0".repeat(spaces.length)));
    return { contentType: "html", content: lines.join("<br>") };
}

/** Used for both the pending card and its replay. Never trim or clip the body. */
export function readReview(value: unknown): { review: Review; title: string; choices: string[] } | string {
    const a = value as Record<string, unknown> | null;
    if (typeof a?.body !== "string" || !a.body.trim()) return "Include the full text to review in body.";
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(a.body)) return "Use plain text without control characters in the review.";
    if (a.body.length > 32_000) return "The review is too long (32,000 characters maximum). Nothing was sent or shown.";
    if (a.kind === "teams") {
        const recipient = typeof a.recipient === "string" ? a.recipient.trim() : "";
        if (recipient.length > 254 || (!UPN.test(recipient) && !GUID.test(recipient))) return "Resolve one Teams recipient to a UPN or GUID first.";
        return { review: { kind: "teams", recipient, body: a.body }, title: "Review Teams draft", choices: [] };
    }
    if (a.kind !== "proposal") return "Use kind teams or proposal.";
    if (typeof a.question !== "string" || !a.question.trim() || a.question.length > 2000) return "Include a short decision question (up to 2,000 characters).";
    const choices = a.choices ?? [];
    if (!Array.isArray(choices) || choices.length > 12 || !choices.every((c): c is string => typeof c === "string" && !!c.trim() && c.length <= 2000))
        return "Use at most 12 nonempty text choices of up to 2,000 characters each.";
    return { review: { kind: "proposal", body: a.body }, title: a.question.trim(), choices };
}
