// Frontend-owned contract shapes for C1.
//
// The backend can later publish the same shapes (or JSON schema / OpenAPI) and
// the UI can swap from `mock-data.js` to real API responses with minimal churn.

/**
 * @typedef {"supported"|"limited"|"placeholder"|"bridge"} SupportLevel
 */

/**
 * @typedef {{read:boolean, send:boolean, attachments:boolean, search:boolean, realtime:string}} CapabilitySet
 */

/**
 * @typedef {{
 *   key: string,
 *   label: string,
 *   hue: string,
 *   supportLevel: SupportLevel,
 *   businessOnly: boolean,
 *   bridgeRequired: boolean,
 *   capabilities: CapabilitySet,
 *   honestNote: string
 * }} ProviderDefinition
 */

/**
 * @typedef {{
 *   provider: string,
 *   status: "connected"|"disconnected"|"error",
 *   display: string,
 *   lastSyncAt: number|null,
 *   error: string|null,
 *   capabilities: CapabilitySet,
 *   supportLevel: SupportLevel
 * }} ConnectorAccount
 */

/**
 * @typedef {{
 *   id: string,
 *   provider: string,
 *   title: string,
 *   snippet: string,
 *   participants: string[],
 *   lastMessageAt: number,
 *   unread: boolean,
 *   actionability: "reply-here"|"business-only"|"bridge-required"
 * }} Conversation
 */

/**
 * @typedef {{
 *   id: string,
 *   at: number,
 *   who: string,
 *   direction: "in"|"out",
 *   text: string
 * }} Message
 */

export {};

