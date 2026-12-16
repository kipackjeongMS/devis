// Headless entry point. Importing it starts no clients, stores, timers or servers.
export {
    CLIENT_NAME, agencyExePath, resolveCopilotRuntime, sessionWorkingDirectory, warmCopilot, stopCopilotClient,
    withCopilotClient, withTemporarySession, sendAndSettle, sendReply, replyText, TurnStoppedError,
    type CopilotRuntime, type SettleOptions, type SettleSession,
} from "./copilot-runtime.mjs";
export { sessionModelState, switchSessionModel, type ModelState } from "./session-model.mjs";
export { getAvailableModels, getModelCatalog, type ModelChoice } from "./models.mjs";
export { sharedMcpServers } from "./shared-playwright.mjs";
export { openMcp, withMcp, McpError, type McpClient, type McpResult } from "./mcp-stdio.mjs";
export { summarize, packInputs, parseSummaries, CHAT_LIMITS, type ChatInput, type ChatSummary, type Importance } from "./summaries.mjs";
export {
    readProfile, scanTeams, teamsMessageLink, TEAMS_LIMITS,
    type AskAudience, type ChatKind, type ChatLine, type SeenAsk, type TeamsMe, type TeamsScan,
} from "./comms-teams.mjs";
export { scanMail, MAIL_LIMITS, type MailLine, type MailScan, type MailTo } from "./comms-mail.mjs";
export { openableOutlookLink } from "./outlook-link.mjs";
export { readS360, readS360Link, slaRank, aliasFrom, type S360Role, type S360Seen } from "./s360.mjs";
export {
    listCalendar, listMeetings, readRecap, MEETING_LIMITS,
    type CalendarEntry, type CalendarMeeting, type MeetingAction, type MeetingNote, type Recap, type RecapState,
} from "./comms-meetings.mjs";
export { parsePrRefs, parseRemote, type PrRef, type RepoRef } from "./pr-links.mjs";
export {
    getMe, listMyOrgs, listProjects, listRepositories, listAssignedPRs, listAuthoredPRs, listActivePRs, listOlderActivePRs,
    getPrSummary, getPrDetail, getPullRequestById, getPrChecks, getPrThreads, listPrThreads, hasCommentedOnPr,
    getAssignedWorkItems, getWorkItems, getWorkItemPrLinks, searchWorkItems,
    type Me, type Pr, type PrDetail, type PrChecks, type Reviewer, type Thread, type InboxComment, type WorkItemInfo,
} from "./ado.mjs";
