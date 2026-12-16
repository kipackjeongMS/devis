// JSON shared by the Today API and renderer. No Node or browser dependencies.
export interface CommsNeed {
    /** Stable across days while the same conversation is waiting. */
    key: string;
    source: "chat" | "mail";
    id: string;
    day: string;
    title: string;
    kind: string;
    people: string[];
    needsYou: string;
    summary: string;
    lastAt: string;
    /** Teams or Outlook; empty when there is no link. */
    link: string;
}

export interface ChatsDigest {
    version: string;
    /** When each important or waiting-on-you conversation last moved. */
    flagged: string[];
}

export interface MeetingsDigest {
    version: string;
    /** When each recap of the last two weeks came in. */
    ready: string[];
}
