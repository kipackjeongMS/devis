// Shared data shapes for the ADO DevOps canvas frontend.
// These mirror the JSON returned by the extension's backend API (see src/api.mts).

/** One reviewer's standing on a PR. `vote`: 10 approved · 5 approved w/ suggestions
 *  · 0 no vote · -5 waiting for author · -10 rejected. */
export interface Reviewer {
  id: string;
  name: string;
  vote: number;
  isRequired: boolean;
  isContainer: boolean; // true = group/team entry, not an individual
}

/** A pull request as returned by GET /api/prs (one list item). */
export interface PR {
  id: number;
  mine: boolean;
  authoredByMe?: boolean; // I created this PR
  title: string;
  org: string;
  project: string;
  repo: string;
  repoId: string;
  sourceRef: string;
  targetRef: string;
  author: string;
  created: string;
  isDraft: boolean;
  status?: string; // active | completed | abandoned
  reviewers?: Reviewer[];
  myVote?: number; // current user's own vote (0 when not an individual reviewer)
  iCommented?: boolean; // current user left at least one non-system comment
  plateDismissed?: boolean; // user hid this PR from My feed
  headCommit?: string; // the source branch's latest commit, which changes on every push
  pushedAt?: string | null; // when the author last pushed (filled in the background)
  myAt?: string | null; // when I last commented or voted
  myKind?: "comment" | "vote" | null;
  url: string;
}

/** A project, or one picked repo in it, whose active PRs ran past the first page of /api/prs. */
export interface CappedProject {
  org: string;
  project: string;
  repo?: string;
}

/** The commit anchors for a PR's latest iteration. */
export interface Commits {
  source: string;
  base: string;
  iteration?: number;
}

/** One changed file in a PR. `_diff` caches the lazily-fetched diff. */
export interface FileChange {
  path: string;
  changeType: string;
  _diff?: Diff;
}

/** One commit on a PR's branch (GET /api/pr-commits), newest first. */
export interface PrCommit {
  id: string;
  /** The list's copy can be cut short (`truncated`); /api/pr-commit has it whole. */
  message: string;
  truncated: boolean;
  author: string;
  email?: string;
  date?: string;
}

/** One commit's own changes (GET /api/pr-commit): diff `files` from `commit.parent` to `commit.id`. */
export interface PrCommitChanges {
  commit: PrCommit & { parent?: string };
  files: FileChange[];
}

/** A single comment inside a thread. */
export interface Comment {
  id: number;
  author: string;
  content: string;
  parentCommentId?: number;
  published?: string;
}

/** A comment thread, optionally anchored to a file/line (or range via endLine). */
export interface Thread {
  id: number;
  status: string;
  filePath?: string | null;
  line?: number | null;
  endLine?: number | null;
  side?: string;
  comments: Comment[];
}

/** PR detail as returned by GET /api/pr. */
export interface Detail {
  description?: string;
  files: FileChange[];
  threads: Thread[];
  commits: Commits;
  status?: string; // active | completed | abandoned
  isDraft?: boolean;
  reviewers?: Reviewer[];
  myVote?: number; // current user's own vote (0 when not an individual reviewer)
  iCommented?: boolean; // current user left at least one (non-system) comment
  autoCompleteSetBy?: string; // display name of whoever enabled auto-complete
  completionOptions?: {
    mergeStrategy?: string;
    deleteSourceBranch?: boolean;
    transitionWorkItems?: boolean;
    mergeCommitMessage?: string;
  };
}

/** One line in a computed diff hunk. */
export interface DiffLine {
  t: string; // "add" | "del" | "ctx"
  o?: number | null; // old (left) line number
  nn?: number | null; // new (right) line number
  text: string;
}

/** Diff as returned by GET /api/diff (or an { _error } placeholder from ensureDiff). */
export interface Diff {
  hunks?: DiffLine[][];
  tooLarge?: boolean;
  oldCount?: number;
  newCount?: number;
  _error?: string;
}

/** A structured, line-anchored review finding — staged as an inline comment. */
export interface Finding {
  id: string;
  file?: string | null;
  line?: number | null;
  endLine?: number | null;
  side?: string | null; // "left" | "right"
  severity?: string | null; // "critical" | "high" | "medium" | "low" | "nit"
  title?: string | null;
  comment: string;
  technicalExplanation?: string | null;
  humanizedComment?: string | null;
  posted?: boolean;
}

/** A structured PR-level concern that is not tied to one changed line. */
export interface SemanticFinding {
  id: string;
  category: string;
  severity: string;
  title: string;
  comment: string;
  files?: string[];
  humanizedComment?: string | null;
  posted?: boolean;
}

/** A stored background-review result (GET /api/review-result[s]). */
export interface Review {
  pr_id?: string;
  status: string; // "pending" | "queued" | "running" | "done" | "error" | "stopped"
  summary?: string;
  story?: string;
  findings?: string;
  findingsList?: Finding[];
  semanticFindingsList?: SemanticFinding[];
  error?: string;
  run_id?: string;
  /** Copilot session that performed the review; follow-ups resume into it. */
  reviewer_session_id?: string | null;
  /** Legacy review-row mirror of the My feed hide preference. */
  dismissed?: number;
  updated_at?: string;
  org?: string;
  project?: string;
  repo?: string;
  repo_id?: string;
  title?: string;
}

export interface ActiveReviewJob {
  pr_id: string;
  org: string;
  project: string;
  repo: string;
  repo_id: string;
  status: string;
}

/** Persisted extension config (GET/POST /api/config). */
export interface Config {
  organizations: string[];
  projects: Record<string, string[]>;
  /** Per org and project, the repos picked to narrow a busy project; a project without any loads whole. */
  repos?: Record<string, Record<string, string[]>>;
  reviewModel: string;
  reviewsDir: string;
  /** Repos Jarvis workers can work in, cloned under the Jarvis folder. */
  codebase?: CodebaseRepo[];
  /** The default folder new Jarvis domains get their own folder in. */
  domainRoot?: string;
  /** Where what needs the user shows in the Workspace: its own panel (the default) or Devis's chat. */
  needsIn?: NeedsIn;
}

export type NeedsIn = "panel" | "chat";

export interface CodebaseRepo {
  org: string;
  project: string;
  repo: string;
}

/** The queue's view: My feed (lanes of PRs that involve you) or All (every PR in scope, by repo). */
export type QueueView = "feed" | "all";

/** One persisted inbox notification (mirrors NotificationRow in store.mts). */
export interface Notification {
  id: string;
  kind: string; // "comment" | "reply"
  pr_id: string | null;
  org: string | null;
  project: string | null;
  repo: string | null;
  repo_id: string | null;
  title: string | null;
  actor: string | null;
  summary: string | null;
  snippet: string | null;
  url: string | null;
  unread: number;
  created_at: string | null;
  read_at: string | null;
}

/** The single client-side app state singleton. */
export interface AppState {
  config: Config;
  prs: PR[];
  /** PRs I authored that aren't in `prs` (other projects, or past the first page). */
  authoredPrs: PR[];
  /** Projects with more active PRs than the first page, for "Load older PRs". */
  cappedProjects: CappedProject[];
  /** Older pages of active PRs, loaded on demand for Reviews; never shown in the queue. */
  olderPrs: PR[];
  org: string;
  project: string;
  queueView: QueueView;
  /** The queue search text; applies to both views. */
  query: string;
  reviews: Record<string, Review>;
  activeReviewJobs: Record<string, ActiveReviewJob>;
  current?: { pr: PR; detail: Detail };
}
