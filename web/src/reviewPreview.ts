import { copyText } from "./clipboard.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";

export type Review = { kind: "teams"; recipient: string; body: string } | { kind: "proposal"; body: string };
export interface ReviewReceipt { review: Review; content: string }

export function reviewPreviewHtml(review: Review): string {
  const label = review.kind === "teams" ? "Teams draft" : "Proposal";
  // HTML parsing normalizes literal CRs; character references preserve the exact body for Copy.
  return `<section class="review-preview" aria-label="${label}">
    <div class="review-head"><strong>${label}</strong><button type="button" class="btn sm ghost" data-review-copy="body" aria-label="Copy ${label.toLowerCase()}">${icon("copy")}Copy</button><span class="review-copy-status" data-v="1" role="status"></span></div>
    ${review.kind === "teams" ? `<div class="review-to">To: <strong>${esc(review.recipient)}</strong></div>` : ""}
    <div class="review-body">${esc(review.body).replace(/\r/g, "&#13;")}</div>
  </section>`;
}

export function reviewReceiptHtml({ review, content }: ReviewReceipt): string {
  return `${reviewPreviewHtml(review)}<p class="review-outcome">${esc(content)}</p>`;
}

export function copyReview(target: Element): boolean {
  const button = target.closest<HTMLElement>("[data-review-copy]");
  const preview = button?.closest(".review-preview");
  if (!preview) return false;
  const text = preview.querySelector(".review-body")?.textContent;
  const status = preview.querySelector(".review-copy-status");
  if (text != null && status) void copyText(text).then(ok => { status.textContent = ok ? "Copied" : "Could not copy. Select the text to copy it."; });
  return true;
}
