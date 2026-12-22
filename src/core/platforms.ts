export const platforms = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  messenger: "Messenger",
} as const;

export type Platform = keyof typeof platforms;
export const platformIds = Object.keys(platforms) as Platform[];
