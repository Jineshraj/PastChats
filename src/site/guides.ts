import { type Platform, platformIds } from "@/core/platforms";

export function generateStaticParams() {
  return platformIds.map(platform => ({ platform }));
}

export type Route = { params: Promise<{ platform: Platform }> };

const importStep="In PastChats, choose Import chat in My Archives or Import here inside a platform or folder.";

export const guides = {
  whatsapp: {
    format: "TXT / ZIP",
    compatibility: "Choose a UTF-8 TXT from Android or iPhone, or a ZIP with one transcript and its media. Device and cloud backups are unsupported.",
    description: "Save an individual or group chat from your phone, with or without photos and voice notes.",
    tip: "Only WhatsApp supports adding messages to a saved chat. Check the overlap before merging. Exports may omit older or view-once messages.",
    prepare: [
      "Open one chat. On Android, tap the three dots → More → Export chat. On iPhone, tap the contact or group name → Export Chat.",
      "Include media for attachments or choose Without media for a smaller file and potentially more history.",
      "Save the TXT or ZIP privately. Note the date order on your phone for dates like 04/05.",
    ],
    load: [
      importStep+" Choose the TXT or ZIP.",
      "Review the date order, first and last dates and participants. Check the destination before saving.",
    ],
    source: "https://faq.whatsapp.com/1180414079177245/",
  },
  telegram: {
    format: "Desktop JSON / ZIP",
    compatibility: "Choose result.json or one ZIP containing it. HTML exports are unsupported. PastChats shows the exported clock time and falls back to UTC for Unix timestamps.",
    description: "Export a single conversation or a collection of cloud chats from Telegram Desktop.",
    tip: "A standalone result.json includes file references only. Importing the same chats again creates copies.",
    prepare: [
      "In Telegram Desktop, open the chat menu → Export chat history. For several chats, use Settings → Advanced → Export Telegram data.",
      "Choose chats, dates and media. Leave unrelated data unchecked. Select Machine-readable JSON and confirm the export.",
      "For media, zip the export folder with one result.json and the original subfolders.",
    ],
    load: [
      importStep+" Choose result.json or the ZIP.",
      "For multiple chats, select conversations and choose Preview. Check the destination and any missing files before saving.",
    ],
    source: "https://core.telegram.org/import-export",
  },
  instagram: {
    format: "DM JSON / ZIP",
    compatibility: "Choose message_1.json and any numbered parts from one chat, or one ZIP for multiple chats. Dates use your device’s timezone. HTML and older flat messages.json exports are unsupported.",
    description: "Save Instagram direct messages and read your conversations with local photos, videos and voice notes.",
    tip: "Shared posts and reels may appear only as links. Importing the same chats again creates copies.",
    prepare: [
      ...metaExport("Instagram"),
      "For one chat, look under messages → inbox, often inside your_instagram_activity. For media or multiple chats, keep the original ZIP.",
    ],
    load: [
      importStep+" Select the ZIP or all numbered JSON parts from one chat folder.",
      "Choose Instagram if asked. Check selected chats, local dates, missing files and destination before saving.",
    ],
    source: "https://www.facebook.com/help/instagram/181231772500920",
  },
  messenger: {
    format: "Message JSON / ZIP",
    compatibility: "Choose message_1.json and any numbered parts from one chat, or one ZIP for multiple chats. Dates appear in UTC. HTML and separate encrypted storage downloads are unsupported.",
    description: "Export Facebook Messenger conversations and read them locally with reactions and attachments.",
    tip: "Encrypted chats may be absent. Avoid mixing accounts. Importing the same chats again creates copies.",
    prepare: [
      ...metaExport("Facebook"),
      "For one chat, look under messages → inbox or archived_threads. For media or multiple chats, use one standard ZIP with complete thread folders and media.",
    ],
    load: [
      importStep+" Select the ZIP or all numbered JSON parts from one chat folder.",
      "Choose Messenger if asked. Check selected chats, UTC dates, text, missing files and destination before saving.",
    ],
    source: "https://www.facebook.com/help/212802592074644",
  },
} satisfies Record<Platform, {format: string; compatibility: string; description: string; tip: string; prepare: string[]; load: string[]; source: string}>;

function metaExport(app: string) {
  return [
    `In ${app} settings, open Accounts Center or Meta Account → Your information and permissions → Export your information. Labels may vary.`,
    `Choose your ${app} profile and export Messages to your device. Leave unrelated data unchecked.`,
    "Select JSON, dates and media quality. Start the export and download all parts when ready.",
  ];
}
