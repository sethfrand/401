// Mock contracts for the UI shell (C1). This mirrors the backend model shape.
// See `contracts.js` for the contract intent.

export const Providers = /** @type {const} */ ({
  gmail: {
    key: "gmail",
    label: "Gmail",
    hue: "var(--gmail)",
    supportLevel: "supported",
    businessOnly: false,
    bridgeRequired: false,
    capabilities: { read: true, send: true, attachments: true, search: true, realtime: "hinted" },
    honestNote: "Direct integration via Google OAuth. (Mocked here.)",
  },
  outlook: {
    key: "outlook",
    label: "Outlook",
    hue: "var(--outlook)",
    supportLevel: "supported",
    businessOnly: false,
    bridgeRequired: false,
    capabilities: { read: true, send: true, attachments: true, search: true, realtime: "delta/subscription" },
    honestNote: "Direct integration via Microsoft Graph OAuth. (Mocked here.)",
  },
  whatsapp: {
    key: "whatsapp",
    label: "WhatsApp",
    hue: "var(--whatsapp)",
    supportLevel: "limited",
    businessOnly: true,
    bridgeRequired: false,
    capabilities: { read: true, send: true, attachments: true, search: false, realtime: "webhook" },
    honestNote:
      "Business-only: feasible via WhatsApp Business Platform (Cloud API). Personal WhatsApp inbox is not available via normal web OAuth.",
  },
  messenger: {
    key: "messenger",
    label: "Messenger",
    hue: "var(--messenger)",
    supportLevel: "limited",
    businessOnly: true,
    bridgeRequired: false,
    capabilities: { read: true, send: true, attachments: true, search: false, realtime: "webhook" },
    honestNote:
      "Business-only: feasible for Pages via Meta APIs. Personal Messenger inbox is not available as a normal “connect my DMs” integration.",
  },
  imessage: {
    key: "imessage",
    label: "iMessage",
    hue: "var(--imessage)",
    supportLevel: "bridge",
    businessOnly: false,
    bridgeRequired: true,
    // C1 does not implement the bridge, so capabilities remain false even though the *concept* is possible via a local companion.
    capabilities: { read: false, send: false, attachments: false, search: false, realtime: "bridge" },
    honestNote:
      "Bridge required: there is no public web API for iMessage inbox access. A user-controlled device bridge is required for real sync.",
  },
});

export function defaultState() {
  const now = Date.now();
  const connections = {
    gmail: {
      provider: "gmail",
      status: "disconnected",
      display: "Not connected",
      lastSyncAt: null,
      error: null,
      capabilities: Providers.gmail.capabilities,
      supportLevel: Providers.gmail.supportLevel,
    },
    outlook: {
      provider: "outlook",
      status: "disconnected",
      display: "Not connected",
      lastSyncAt: null,
      error: null,
      capabilities: Providers.outlook.capabilities,
      supportLevel: Providers.outlook.supportLevel,
    },
    whatsapp: {
      provider: "whatsapp",
      status: "disconnected",
      display: "Business account required",
      lastSyncAt: null,
      error: null,
      capabilities: Providers.whatsapp.capabilities,
      supportLevel: Providers.whatsapp.supportLevel,
    },
    messenger: {
      provider: "messenger",
      status: "disconnected",
      display: "Page / business permissions required",
      lastSyncAt: null,
      error: null,
      capabilities: Providers.messenger.capabilities,
      supportLevel: Providers.messenger.supportLevel,
    },
    imessage: {
      provider: "imessage",
      status: "disconnected",
      display: "Requires device bridge",
      lastSyncAt: null,
      error: null,
      capabilities: Providers.imessage.capabilities,
      supportLevel: Providers.imessage.supportLevel,
    },
  };

  const conversations = [
    {
      id: "c_gmail_1",
      provider: "gmail",
      title: "Receipt: Hardware order",
      snippet: "Your order shipped. Tracking attached.",
      participants: ["Acme Store", "You"],
      lastMessageAt: now - 1000 * 60 * 14,
      unread: true,
      actionability: "reply-here",
    },
    {
      id: "c_outlook_1",
      provider: "outlook",
      title: "Project: weekly sync",
      snippet: "Agenda draft for Friday.",
      participants: ["Jordan", "You", "Team"],
      lastMessageAt: now - 1000 * 60 * 46,
      unread: false,
      actionability: "reply-here",
    },
    {
      id: "c_whatsapp_1",
      provider: "whatsapp",
      title: "Inbound: Customer inquiry",
      snippet: "Can you confirm the appointment time?",
      participants: ["+1 (555) 0189", "Your Business"],
      lastMessageAt: now - 1000 * 60 * 110,
      unread: true,
      actionability: "business-only",
    },
    {
      id: "c_messenger_1",
      provider: "messenger",
      title: "Page DM: Storefront question",
      snippet: "Do you have this in stock?",
      participants: ["Facebook User", "Your Page"],
      lastMessageAt: now - 1000 * 60 * 250,
      unread: false,
      actionability: "business-only",
    },
    {
      id: "c_imessage_1",
      provider: "imessage",
      title: "Family group",
      snippet: "Dinner at 7?",
      participants: ["Mom", "You", "Alex"],
      lastMessageAt: now - 1000 * 60 * 380,
      unread: true,
      actionability: "bridge-required",
    },
  ];

  const messages = {
    c_gmail_1: [
      {
        id: "m1",
        at: now - 1000 * 60 * 50,
        who: "Acme Store",
        direction: "in",
        text: "Your order is on the way. Tracking attached.",
      },
      { id: "m2", at: now - 1000 * 60 * 14, who: "You", direction: "out", text: "Thanks, got it." },
    ],
    c_outlook_1: [
      {
        id: "m1",
        at: now - 1000 * 60 * 70,
        who: "Jordan",
        direction: "in",
        text: "Draft agenda: blockers, next sprint, budget.",
      },
      { id: "m2", at: now - 1000 * 60 * 46, who: "You", direction: "out", text: "Add hiring updates." },
    ],
    c_whatsapp_1: [
      {
        id: "m1",
        at: now - 1000 * 60 * 120,
        who: "+1 (555) 0189",
        direction: "in",
        text: "Can you confirm the appointment time?",
      },
    ],
    c_messenger_1: [
      { id: "m1", at: now - 1000 * 60 * 250, who: "Facebook User", direction: "in", text: "Do you have this in stock?" },
    ],
    c_imessage_1: [
      { id: "m1", at: now - 1000 * 60 * 390, who: "Mom", direction: "in", text: "Dinner at 7?" },
      { id: "m2", at: now - 1000 * 60 * 380, who: "Alex", direction: "in", text: "Works for me." },
    ],
  };

  const activity = [
    { id: "a1", at: now - 1000 * 60 * 9, level: "info", text: "UI shell booted (mock). No external services." },
    { id: "a2", at: now - 1000 * 60 * 33, level: "warn", text: "iMessage connector requires a device bridge (not implemented)." },
    { id: "a3", at: now - 1000 * 60 * 56, level: "info", text: "WhatsApp/Messenger are business-only connectors." },
  ];

  const settings = {
    mode: "unified", // unified | readonly
    retentionDays: 90,
    storeBodies: true,
    storeAttachments: false,
    redactInLogs: true,
  };

  return {
    version: 1,
    bannerDismissed: false,
    connections,
    conversations,
    messages,
    activity,
    settings,
    ui: {
      route: "inbox",
      inbox: { scope: "all", providerFilter: "all", selectedConversationId: conversations[0]?.id ?? null },
      search: { q: "", provider: "all", hasAttachments: "any" },
    },
  };
}
