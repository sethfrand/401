function ms(iso) {
  return new Date(String(iso)).getTime();
}

function computeActionability(providerId, supportLevel) {
  if (providerId === "imessage") return "bridge-required";
  if (supportLevel === "limited") return "business-only";
  return "reply-here";
}

function buildConnectorViews(ds) {
  const providers = new Map(ds.providers.map((p) => [p.id, p]));
  const syncByAcct = new Map(ds.syncStates.map((s) => [s.connectorAccountId, s]));

  return ds.connectorAccounts.map((acct) => {
    const p = providers.get(acct.provider);
    const sync = syncByAcct.get(acct.id) || null;
    return {
      id: acct.id,
      provider: acct.provider,
      status: acct.status,
      display: acct.address || acct.displayName || "Connected",
      lastSyncAt: acct.lastSyncAt ? ms(acct.lastSyncAt) : null,
      error: acct.errorMessage || acct.errorCode || null,
      supportLevel: acct.supportLevel || p?.supportLevel || "limited",
      rawCapabilities: acct.capabilities || p?.capabilities || {},
      syncState: sync,
      requirementNote: p?.requirementNote || "",
      connectMethod: p?.connectMethod || "unknown",
      label: p?.label || acct.provider,
    };
  });
}

function buildConversationViews(ds) {
  const providers = new Map(ds.providers.map((p) => [p.id, p]));
  const connectorById = new Map(ds.connectorAccounts.map((a) => [a.id, a]));
  const participantsById = new Map(ds.participants.map((p) => [p.id, p]));
  const participantsByConvId = new Map();
  for (const p of ds.participants) {
    const arr = participantsByConvId.get(p.conversationId) || [];
    arr.push(p);
    participantsByConvId.set(p.conversationId, arr);
  }

  const messagesByConv = new Map();
  for (const m of ds.messages) {
    const arr = messagesByConv.get(m.conversationId) || [];
    arr.push(m);
    messagesByConv.set(m.conversationId, arr);
  }

  const out = [];
  for (const c of ds.conversations) {
    const acct = connectorById.get(c.connectorAccountId);
    if (!acct) continue;
    const p = providers.get(acct.provider);

    const parts = (participantsByConvId.get(c.id) || [])
      .filter((pp) => !pp.isSelf)
      .map((pp) => pp.displayName || pp.address || "Unknown")
      .slice(0, 4);

    const msgs = (messagesByConv.get(c.id) || []).slice().sort((a, b) => ms(b.sentAt) - ms(a.sentAt));
    const last = msgs[0] || null;
    const sender = last?.senderParticipantId ? participantsById.get(last.senderParticipantId) : null;
    const snippet = last ? (last.bodyText || last.snippet || "") : "";

    out.push({
      id: c.id,
      provider: acct.provider,
      title: c.title || `${p?.label || acct.provider} thread`,
      participants: parts.length ? parts : ["(no participants)"],
      snippet: snippet ? String(snippet).slice(0, 160) : "",
      unread: (c.unreadCount || 0) > 0,
      lastMessageAt: ms(c.lastMessageAt),
      actionability: computeActionability(acct.provider, acct.supportLevel || p?.supportLevel || "limited"),
      // Extra debug fields are okay; UI ignores what it doesn't know.
      _meta: {
        connectorAccountId: c.connectorAccountId,
        lastSender: sender ? (sender.displayName || sender.address) : null,
      },
    });
  }
  out.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  return out;
}

function buildMessageViews(ds, conversationId, { cursorItems = null } = {}) {
  const partsById = new Map(ds.participants.map((p) => [p.id, p]));

  const msgs = (cursorItems || ds.messages.filter((m) => m.conversationId === conversationId)).slice();
  msgs.sort((a, b) => ms(a.sentAt) - ms(b.sentAt));

  return msgs.map((m) => {
    const sender = m.senderParticipantId ? partsById.get(m.senderParticipantId) : null;
    return {
      id: m.id,
      at: ms(m.sentAt),
      who: sender?.displayName || sender?.address || (m.direction === "out" ? "You" : "Unknown"),
      direction: m.direction,
      text: m.bodyText || m.snippet || "",
      hasAttachments: !!m.hasAttachments,
    };
  });
}

module.exports = {
  buildConnectorViews,
  buildConversationViews,
  buildMessageViews,
  computeActionability,
};

