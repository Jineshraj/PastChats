import { type Platform, platformIds } from "@/core/platforms";

export function generateStaticParams() {
  return platformIds.map(platform => ({ platform }));
}

export type Route = { params: Promise<{ platform: Platform }> };

export const guides = {
  whatsapp: {
    format: "TXT / ZIP",
    description: "Save an individual or group chat from your phone, with or without photos and voice notes.",
    tip: "WhatsApp exports one chat at a time. Keep the transcript and its attachments together, and record the date format on your phone so you can interpret dates like 04/05 later.",
    steps: [
      "Open the conversation in WhatsApp. On Android, open the three-dot menu, choose More, then Export chat. On iPhone, tap the contact or group name and choose Export Chat.",
      "Choose whether to include media. For a smaller transcript, choose Without media. Including media can limit how far back the export goes.",
      "Choose a local folder in the share sheet if available. Keep the original text file or ZIP intact.",
      "Check the first and last dates. Some messages, including view-once content, may be absent. A text export cannot restore the conversation inside WhatsApp.",
    ],
    source: "https://faq.whatsapp.com/1180414079177245/",
  },
  telegram: {
    format: "Desktop JSON / ZIP",
    description: "Export a single conversation or a collection of cloud chats from Telegram Desktop.",
    tip: "Keep the original folder structure for attachments. A standalone result.json includes messages and file references only.",
    steps: [
      "In Telegram Desktop, open the chat menu and select Export chat history. For multiple chats, go to Settings, then Advanced, then Export Telegram data.",
      "Choose the chat categories, date range and media you need. Leave unrelated account data unchecked. Choose Machine-readable JSON, start the export and follow any confirmation prompts.",
      "Find result.json in the export folder. To include media, compress the folder into a standard ZIP with result.json alongside the original subfolders. Include only one result.json.",
      "Open Import chat in PastChats. Choose result.json or the ZIP. For multiple chats, select conversations and choose Preview. Check the destination and any missing files before importing.",
      "Use up to 32 MiB of JSON and 250,000 messages per export. ZIP limits are 1 GiB compressed and expanded, 10,000 entries and 128 MiB per file. Try a shorter date range or less media on phones.",
    ],
    source: "https://core.telegram.org/import-export",
  },
  messenger: {
    format: "JSON / HTML",
    description: "Request a copy of your Messenger conversations and choose a date range for the download.",
    tip: "A download can span several files. Keep each part, and check that the threads and dates you need are present. Encrypted chats may require a separate download from secure storage.",
    steps: [
      "Open your Facebook settings and find Your information and permissions in Accounts Center or Meta Account settings. Menu labels can vary by account.",
      "Choose the option to export your information. Create an export for the profile you use with Messenger and select your device as the destination.",
      "Select Messages, check the date range and choose JSON for structured data or HTML for reading. Start the request.",
      "When Meta tells you the files are ready, download all parts and check the conversations. If encrypted messages are missing, check Messenger’s secure storage settings.",
    ],
    source: "https://www.facebook.com/help/212802592074644",
  },
} satisfies Record<Platform, {format: string; description: string; tip: string; steps: string[]; source: string}>;
