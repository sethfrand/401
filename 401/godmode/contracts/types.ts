export type ProviderId =
  | "gmail"
  | "outlook"
  | "whatsapp"
  | "messenger"
  | "imessage";

export type SupportLevel = "supported" | "limited" | "placeholder" | "bridge";
export type ConnectorStatus =
  | "connected"
  | "pending"
  | "needs_reauth"
  | "error"
  | "disconnected";

export type ConnectMethod = "oauth" | "meta_business" | "bridge" | "none";

export type CapabilityKey =
  | "read_history"
  | "realtime_hints"
  | "send"
  | "attachments"
  | "search"
  | "webhooks";

export type CapabilityFlags = Record<CapabilityKey, boolean>;

export type IsoDateTime = string; // ISO-8601, e.g. "2026-04-10T21:41:00.000Z"

export interface ProviderDefinition {
  id: ProviderId;
  label: string;
  connectMethod: ConnectMethod;
  supportLevel: SupportLevel;
  // Short, honest note about what's required or why it is limited.
  requirementNote: string;
  capabilities: CapabilityFlags;
}

export interface ConnectorAccount {
  id: string;
  userId: string;
  provider: ProviderId;
  status: ConnectorStatus;
  supportLevel: SupportLevel;
  capabilities: CapabilityFlags;

  displayName: string;
  externalAccountId?: string;
  address?: string; // email / phone / page id (provider-specific)

  lastSyncAt?: IsoDateTime;
  errorCode?: string;
  errorMessage?: string;
}

export interface Conversation {
  id: string;
  userId: string;
  connectorAccountId: string;
  providerConversationId: string;

  title?: string;
  isGroup: boolean;
  lastMessageAt: IsoDateTime;
  unreadCount?: number;

  // Provider-specific opaque metadata used for later expansion.
  metadata?: Record<string, unknown>;
}

export interface Participant {
  id: string;
  userId: string;
  conversationId: string;
  providerParticipantId?: string;
  displayName: string;
  address?: string;
  isSelf: boolean;
}

export type MessageDirection = "in" | "out";
export type MessageStatus = "delivered" | "pending" | "failed";

export interface Message {
  id: string;
  userId: string;
  conversationId: string;
  connectorAccountId: string;
  providerMessageId: string;

  direction: MessageDirection;
  status?: MessageStatus;

  sentAt: IsoDateTime;
  snippet?: string;
  bodyText?: string;
  hasAttachments: boolean;

  senderParticipantId?: string;
  metadata?: Record<string, unknown>;
}

export interface Attachment {
  id: string;
  userId: string;
  messageId: string;

  providerAttachmentId?: string;
  filename: string;
  mimeType: string;
  sizeBytes?: number;

  // For MVP shell: store an honest pointer rather than pretending the attachment is local.
  remoteHint?: string;
  storageKey?: string;
}

export type SyncStateStatus = "idle" | "syncing" | "degraded" | "error";

export interface SyncState {
  connectorAccountId: string;
  status: SyncStateStatus;
  lastSuccessfulSyncAt?: IsoDateTime;
  inFlightJobType?: "initial" | "incremental" | "webhook" | "backfill";
  nextRunAt?: IsoDateTime;
  lastError?: string;
}

export interface DomainDataset {
  version: number;
  generatedAt: IsoDateTime;
  userId: string;

  providers: ProviderDefinition[];
  connectorAccounts: ConnectorAccount[];
  syncStates: SyncState[];
  conversations: Conversation[];
  participants: Participant[];
  messages: Message[];
  attachments: Attachment[];
}

