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
    tip: "WhatsApp exports one chat at a time. Keep the transcript and its attachments together, and record the date format on your phone so you can interpret dates like 04/05 later.",
    steps: [
      "Open the conversation in WhatsApp. On Android, open the three-dot menu, choose More, then Export chat. On iPhone, tap the contact or group name and choose Export Chat.",
      "Choose whether to include media. For a smaller transcript, choose Without media. Including media can limit how far back the export goes.",
      "Choose a local folder in the share sheet if available. Keep the original text file or ZIP intact.",
      importStep+" Select the TXT or ZIP, review the date order and participants, then choose a folder. Only include files from this conversation in the ZIP.",
      "Check the first and last dates. Some messages, including view-once content, may be absent. A text export cannot restore the conversation inside WhatsApp.",
    ],
    source: "https://faq.whatsapp.com/1180414079177245/",
  },
  telegram: {
    format: "Desktop JSON / ZIP",
    compatibility: "Choose result.json or one ZIP containing it. HTML exports are unsupported. PastChats shows the exported clock time and falls back to UTC for Unix timestamps.",
    description: "Export a single conversation or a collection of cloud chats from Telegram Desktop.",
    tip: "Keep the original folder structure for attachments. A standalone result.json includes messages and file references only.",
    steps: [
      "In Telegram Desktop, open the chat menu and select Export chat history. For multiple chats, go to Settings, then Advanced, then Export Telegram data.",
      "Choose the chat categories, date range and media you need. Leave unrelated account data unchecked. Choose Machine-readable JSON, start the export and follow any confirmation prompts.",
      "Find result.json in the export folder. To include media, compress the folder into a standard ZIP with result.json alongside the original subfolders. Include only one result.json.",
      importStep+" Choose result.json or the ZIP. For multiple chats, select conversations and choose Preview. Check the destination and any missing files before importing. Reimporting creates new copies.",
    ],
    source: "https://core.telegram.org/import-export",
  },
  instagram: {
    format: "DM JSON / ZIP",
    compatibility: "Choose message_1.json and any numbered parts from one chat, or one ZIP for multiple chats. Dates use your device’s timezone. HTML and older flat messages.json exports are unsupported.",
    description: "Save Instagram direct messages and read your conversations with local photos, videos and voice notes.",
    tip: "Keep the original export. Standalone JSON contains references to media. Use the original ZIP to include the files. Shared posts and reels may appear only as links.",
    steps: [
      "Open Instagram settings. In Accounts Center or Meta Account, find Your information and permissions and choose Export your information. Menu labels can vary.",
      "Create an export for your Instagram profile. Choose to export to your device, select Messages and leave unrelated data unchecked.",
      "Choose JSON, the date range and media quality. Start the export and download it when ready.",
      "For a single chat, find messages → inbox inside your download, often under your_instagram_activity. Select message_1.json and all its numbered parts from the same folder together.",
      "For media or multiple chats, choose one ZIP with the original conversation folders. "+importStep+" Select Instagram if prompted, then check the conversations you want.",
      "Review the local dates, text and missing files. Choose an Instagram folder and confirm. Reimporting creates new copies.",
    ],
    source: "https://www.facebook.com/help/instagram/181231772500920",
  },
  messenger: {
    format: "Message JSON / ZIP",
    compatibility: "Choose message_1.json and any numbered parts from one chat, or one ZIP for multiple chats. Dates appear in UTC. HTML and separate encrypted storage downloads are unsupported.",
    description: "Export Facebook Messenger conversations and read them locally with reactions and attachments.",
    tip: "Keep a private copy of the full export. Encrypted chats may be absent. A separate secure storage download uses a different format.",
    steps: [
      "Open your Facebook settings. In Accounts Center or Meta Account, find Your information and permissions, then Export your information. Menu labels may vary.",
      "Create an export for your Facebook profile. Choose your device as the destination, select Messages and leave unrelated categories unchecked.",
      "Choose a date range, media quality and JSON format. Start the export. Download all available files when Meta confirms they are ready.",
      "For one thread, look under messages → inbox or archived_threads. Select message_1.json and any other numbered JSON files in that conversation together. Attachments require the ZIP.",
      "For several conversations, choose one ZIP containing the original thread folders and media. Avoid combining account exports. If the download spans ZIPs, prepare a standard ZIP containing just the complete thread folders you need.",
      importStep+" Select Messenger if prompted. Select the conversations, check UTC dates, text encoding and missing files in Preview, then choose a Messenger folder. Reimporting creates new copies.",
    ],
    source: "https://www.facebook.com/help/212802592074644",
  },
} satisfies Record<Platform, {format: string; compatibility: string; description: string; tip: string; steps: string[]; source: string}>;
