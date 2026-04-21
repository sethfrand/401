import type { CapabilityFlags, ProviderDefinition } from "./types";

const baseCapabilities = (overrides: Partial<CapabilityFlags>): CapabilityFlags => ({
  read_history: false,
  realtime_hints: false,
  send: false,
  attachments: false,
  search: false,
  webhooks: false,
  ...overrides,
});

export const PROVIDERS: ProviderDefinition[] = [
  {
    id: "gmail",
    label: "Gmail",
    connectMethod: "oauth",
    supportLevel: "supported",
    requirementNote: "Direct OAuth via Google. Works for personal and Workspace accounts (subject to app verification and scope review).",
    capabilities: baseCapabilities({
      read_history: true,
      realtime_hints: true,
      send: true,
      attachments: true,
      search: true,
      webhooks: true,
    }),
  },
  {
    id: "outlook",
    label: "Outlook",
    connectMethod: "oauth",
    supportLevel: "supported",
    requirementNote: "Direct OAuth via Microsoft Graph. Some org tenants may require admin consent.",
    capabilities: baseCapabilities({
      read_history: true,
      realtime_hints: true,
      send: true,
      attachments: true,
      search: true,
      webhooks: true,
    }),
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    connectMethod: "meta_business",
    supportLevel: "limited",
    requirementNote: "Business-only (WhatsApp Business Platform / Cloud API). Does not connect personal WhatsApp inboxes.",
    capabilities: baseCapabilities({
      read_history: true,
      realtime_hints: true,
      send: true,
      attachments: true,
      search: false,
      webhooks: true,
    }),
  },
  {
    id: "messenger",
    label: "Facebook Messenger",
    connectMethod: "meta_business",
    supportLevel: "limited",
    requirementNote: "Page/business messaging only. Does not connect a user's personal Facebook Messenger inbox.",
    capabilities: baseCapabilities({
      read_history: true,
      realtime_hints: true,
      send: true,
      attachments: true,
      search: false,
      webhooks: true,
    }),
  },
  {
    id: "imessage",
    label: "iMessage",
    connectMethod: "bridge",
    supportLevel: "bridge",
    requirementNote: "No sanctioned web API. Requires a user-controlled device bridge (e.g., macOS companion) for real inbox sync.",
    capabilities: baseCapabilities({
      read_history: false,
      realtime_hints: false,
      send: false,
      attachments: false,
      search: false,
      webhooks: false,
    }),
  },
];

export const PROVIDER_BY_ID: Record<string, ProviderDefinition> = Object.fromEntries(
  PROVIDERS.map((p) => [p.id, p]),
);

