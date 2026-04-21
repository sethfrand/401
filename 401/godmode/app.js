import { Providers } from "./mock-data.js";
import { getDomain, refreshDomain, subscribeDomain, loadConversationMessages, searchMessages } from "./data-client.js";
import { getState, setState, subscribe } from "./state.js";
import { el, fmtTime } from "./ui.js";

const ROUTES = [
  { key: "inbox", label: "Inbox", dot: "rgba(18,18,18,0.45)" },
  { key: "search", label: "Search", dot: "rgba(10,91,211,0.55)" },
  { key: "connections", label: "Connections", dot: "rgba(15,139,76,0.55)" },
  { key: "activity", label: "Activity", dot: "rgba(178,103,0,0.6)" },
  { key: "settings", label: "Settings", dot: "rgba(18,18,18,0.35)" },
];

/** @type {Set<string>} */
const _messageLoadsInFlight = new Set();

function uid() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
  } catch {
    // ignore
  }
  return `id_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
}

function routeFromHash() {
  const h = (location.hash || "#inbox").replace(/^#/, "");
  const valid = new Set(ROUTES.map((r) => r.key));
  return valid.has(h) ? h : "inbox";
}

function setRoute(route) {
  location.hash = `#${route}`;
}

function providerHue(providerKey) {
  return Providers[providerKey]?.hue || "rgba(18,18,18,0.35)";
}

function providerLabel(providerKey) {
  const d = getDomain();
  const conn = d.connectorsByProvider[providerKey];
  const pol = d.policy.providersById[providerKey];
  return conn?.label || pol?.label || Providers[providerKey]?.label || providerKey;
}

function providerBadge(providerKey, extra = "") {
  const p = Providers[providerKey];
  const title = getDomain().connectorsByProvider[providerKey]?.requirementNote || p?.honestNote || "";
  return el("span", { class: "providerBadge", title }, [
    el("span", { class: "swatch", style: { background: providerHue(providerKey) } }),
    el("span", { text: providerLabel(providerKey) }),
    extra ? el("span", { class: "mono muted", text: extra }) : null,
  ]);
}

function providerStatus(providerKey, conn) {
  const status = String(conn?.status || "disconnected");
  const sync = String(conn?.syncState?.status || "");

  // Gmail/Outlook: NOT CONNECTED / CONNECTED / NEEDS RE-AUTH
  if (providerKey === "gmail" || providerKey === "outlook") {
    if (status === "connected") return { cls: "status ok", text: "CONNECTED" };
    if (status === "needs_reauth" || status === "error") return { cls: "status warn", text: "NEEDS RE-AUTH" };
    return { cls: "status warn", text: "NOT CONNECTED" };
  }

  // WhatsApp: BUSINESS REQUIRED / CONNECTED (BUSINESS)
  if (providerKey === "whatsapp") {
    if (status === "connected") return { cls: "status ok", text: "CONNECTED (BUSINESS)" };
    return { cls: "status warn", text: "BUSINESS REQUIRED" };
  }

  // Messenger: PAGE REQUIRED / CONNECTED (PAGE)
  if (providerKey === "messenger") {
    if (status === "connected") return { cls: "status ok", text: "CONNECTED (PAGE)" };
    return { cls: "status warn", text: "PAGE REQUIRED" };
  }

  // iMessage: BRIDGE REQUIRED / BRIDGE PAIRED / BRIDGE OFFLINE
  if (providerKey === "imessage") {
    if (status === "error") return { cls: "status bad", text: "BRIDGE OFFLINE" };
    if (status === "connected") {
      if (sync === "degraded" || sync === "error") return { cls: "status bad", text: "BRIDGE OFFLINE" };
      return { cls: "status ok", text: "BRIDGE PAIRED" };
    }
    return { cls: "status warn", text: "BRIDGE REQUIRED" };
  }

  // Fallback
  if (status === "connected") return { cls: "status ok", text: "CONNECTED" };
  return { cls: "status warn", text: "NOT CONNECTED" };
}

function statusPill(providerKey, conn) {
  const st = providerStatus(providerKey, conn);
  const hint = conn?.error ? String(conn.error) : "";
  return el("span", { class: st.cls, text: st.text, title: hint });
}

function bestCapabilityFlags(providerKey, conn) {
  const p = Providers[providerKey];
  const pol = getDomain().policy.providersById[providerKey];
  const raw = conn?.rawCapabilities || conn?.capabilities || {};
  const read = !!(raw.read_history ?? raw.read ?? pol?.capabilities?.read_history ?? p?.capabilities?.read);
  const send = !!(raw.send ?? pol?.capabilities?.send ?? p?.capabilities?.send);
  const attachments = !!(raw.attachments ?? pol?.capabilities?.attachments ?? p?.capabilities?.attachments);
  const search = !!(raw.search ?? pol?.capabilities?.search ?? p?.capabilities?.search);
  const realtimeHints = !!(raw.realtime_hints ?? raw.webhooks ?? pol?.capabilities?.realtime_hints ?? p?.capabilities?.realtime);
  const realtime = realtimeHints ? "hints/webhooks" : "polling";
  return { read, send, attachments, search, realtime };
}

function effectiveCapabilities(providerKey, conn) {
  const best = bestCapabilityFlags(providerKey, conn);
  const source = getDomain().source.kind;

  // Conservative: until a source is actually connected (or a bridge is paired),
  // treat capabilities as unavailable.
  if (!conn || conn.status !== "connected") {
    return { ...best, read: false, send: false, attachments: false, search: false, realtime: "none" };
  }

  // If we're running from the backend-owned mock dataset, treat it as a snapshot,
  // not proof of a live connector.
  if (source === "mock-domain") return { ...best, realtime: "snapshot" };
  if (source === "legacy-mock") return { ...best, realtime: "mock" };
  return best;
}

function capabilityRow(providerKey, conn) {
  const caps = effectiveCapabilities(providerKey, conn);
  const tags = [];
  const add = (k, ok, note) => {
    tags.push(
      el(
        "span",
        {
          class: "status " + (ok ? "ok" : "warn"),
          title: note,
          text: k.toUpperCase(),
        },
        [],
      ),
    );
  };
  add("read", !!caps.read, conn?.status === "connected" ? "Available for this connected source." : "Unavailable until connected.");
  add("send", !!caps.send, conn?.status === "connected" ? "Available for this connected source." : "Unavailable until connected.");
  add("files", !!caps.attachments, conn?.status === "connected" ? "Available for this connected source." : "Unavailable until connected.");
  add("search", !!caps.search, conn?.status === "connected" ? "Available for this connected source." : "Unavailable until connected.");
  const source = getDomain().source.kind;
  const syncStatus = conn?.syncState?.status || "unknown";
  const syncOk =
    source === "api" &&
    conn?.status === "connected" &&
    syncStatus !== "error" &&
    syncStatus !== "degraded";
  const syncNote =
    source === "api"
      ? `API mode: sync=${syncStatus}.`
      : source === "mock-domain"
        ? "Mock dataset: values are a snapshot, not a live connector."
        : "Legacy mock: no external provider sync is running.";
  add("sync", syncOk, `Realtime: ${caps.realtime}. ${syncNote}`);
  return el("div", { class: "chiprow" }, tags);
}

function searchScopeSummary() {
  const d = getDomain();
  if (d.source.kind !== "api") {
    const label = d.source.kind === "mock-domain" ? "snapshot" : "legacy mock";
    return {
      text: `Search: local ${label}`,
      title: "Search results come from local stored/snapshot message text (no live provider search).",
    };
  }

  const order = ["gmail", "outlook", "whatsapp", "messenger", "imessage"];
  const searchable = [];
  const connectedNoSearch = [];
  const setup = [];

  for (const id of order) {
    const conn = d.connectorsByProvider[id];
    const label = providerLabel(id);
    if (!conn || conn.status !== "connected") {
      const pol = d.policy.providersById[id];
      if (pol?.gating?.requiresBridge) setup.push(`${label} (bridge)`);
      else if (pol?.gating?.accountType === "business") setup.push(`${label} (biz)`);
      else setup.push(label);
      continue;
    }
    const caps = effectiveCapabilities(id, conn);
    if (caps.search) searchable.push(label);
    else connectedNoSearch.push(label);
  }

  const parts = [];
  parts.push(`Searchable: ${searchable.length ? searchable.join(", ") : "none"}`);
  if (connectedNoSearch.length) parts.push(`Connected (no search): ${connectedNoSearch.join(", ")}`);
  if (setup.length) parts.push(`Setup: ${setup.join(", ")}`);

  return { text: parts[0], title: parts.join(" | ") };
}

function openModal(title, bodyNode, actions = []) {
  const priorFocus = /** @type {HTMLElement|null} */ (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const titleId = `modal_title_${uid()}`;

  const overlay = el("div", {
    class: "modalOverlay",
    onClick: (e) => {
      if (e.target === overlay) close();
    },
  });

  function close() {
    overlay.removeEventListener("keydown", onKeyDown);
    overlay.remove();
    try {
      priorFocus?.focus();
    } catch {
      // ignore
    }
  }

  function focusables() {
    return /** @type {HTMLElement[]} */ (
      Array.from(
        modal.querySelectorAll(
          'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])',
        ),
      )
    );
  }

  function onKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab") return;

    const f = focusables();
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    const active = document.activeElement;

    if (e.shiftKey) {
      if (active === first || !modal.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  const closeBtn = el("button", { class: "btn subtle", text: "Close", onClick: () => close() });

  const modal = el("div", { class: "modal fadeIn", role: "dialog", aria: { modal: "true", labelledby: titleId } }, [
    el("div", { class: "mh" }, [el("h3", { id: titleId, text: title }), closeBtn]),
    el("div", { class: "mb" }, [bodyNode, el("div", { class: "footerActions" }, actions)]),
  ]);

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  overlay.addEventListener("keydown", onKeyDown);
  setTimeout(() => closeBtn.focus(), 0);
  return close;
}

function ensureActivity(text, level = "info") {
  setState((s) => {
    s.activity.unshift({ id: `a_${uid()}`, at: Date.now(), level, text });
    return s;
  });
}

function connectSim(providerKey, mode = "direct") {
  if (getDomain().source.kind !== "legacy-mock") return;
  const p = Providers[providerKey];
  setState((s) => {
    const c = s.connections[providerKey];
    if (!c) return s;
    c.status = "connected";
    c.lastSyncAt = Date.now();
    c.error = null;
    if (providerKey === "whatsapp") c.display = "Business number connected (mock)";
    if (providerKey === "messenger") c.display = "Page connected (mock)";
    if (providerKey === "imessage") c.display = "Device bridge paired (mock)";
    if (providerKey === "gmail") c.display = "user@gmail.com (mock)";
    if (providerKey === "outlook") c.display = "user@outlook.com (mock)";
    return s;
  });
  ensureActivity(`${p.label} connected (${mode}, mock).`, "info");
}

function disconnectSim(providerKey) {
  if (getDomain().source.kind !== "legacy-mock") return;
  const p = Providers[providerKey];
  setState((s) => {
    const c = s.connections[providerKey];
    if (!c) return s;
    c.status = "disconnected";
    c.lastSyncAt = null;
    c.error = null;
    c.display = Providers[providerKey].bridgeRequired
      ? "Requires device bridge"
      : Providers[providerKey].businessOnly
        ? "Business account required"
        : "Not connected";
    return s;
  });
  ensureActivity(`${p.label} disconnected.`, "warn");
}

function Topbar(routeKey) {
  const state = getState();
  const domain = getDomain();
  const connectors = Object.values(domain.connectorsByProvider || {});
  const connectedCount = connectors.filter((c) => c.status === "connected").length;
  const sourceText =
    domain.source.kind === "api"
      ? "source:api"
      : domain.source.kind === "mock-domain"
        ? "source:mock-domain"
        : "source:legacy-mock";

  const scope = searchScopeSummary();

  const onSubmitSearch = (e) => {
    e.preventDefault?.();
    setRoute("search");
  };

  return el("div", { class: "topbar" }, [
    el("div", { class: "brand" }, [
      el("h1", { text: "Godmode Inbox" }),
      el("span", { class: "sub", text: `${sourceText}  sources:${connectedCount}  mode:${state.settings.mode}` }),
    ]),
    el("form", { class: "topSearch", onSubmit: onSubmitSearch, aria: { label: "Global search" } }, [
      el("input", {
        type: "search",
        value: state.ui.search.q,
        placeholder: "Search all messages...",
        aria: { describedby: "topSearchScope" },
        onInput: (e) =>
          setState((st) => {
            st.ui.search.q = e.target.value;
            return st;
          }),
      }),
      el("button", { class: "btn subtle", type: "submit", text: "Search" }),
      el("div", { id: "topSearchScope", class: "scopeLine mono muted", title: scope.title, text: scope.text }),
    ]),
    el(
      "nav",
      { class: "nav" },
      [
        el("button", {
          class: "pill",
          type: "button",
          aria: { current: "false" },
          onClick: () => refreshDomain(),
        }, [
          el("span", { class: "dot", style: { background: "rgba(18,18,18,0.35)" } }),
          el("span", { text: domain.meta?.loading ? "Refreshing..." : "Refresh" }),
        ]),
        ...ROUTES.map((r) =>
        el(
          "a",
          {
            class: "pill",
            href: `#${r.key}`,
            aria: { current: r.key === routeKey ? "page" : "false" },
          },
          [el("span", { class: "dot", style: { background: r.dot } }), el("span", { text: r.label })],
        ),
      ),
      ],
    ),
  ]);
}

function Banner() {
  const s = getState();
  if (s.bannerDismissed) return null;
  const domain = getDomain();
  const detail = domain.source.kind === "api"
    ? "API mode: the UI will read local /api endpoints if available."
    : domain.source.kind === "mock-domain"
      ? "Mock-domain mode: reading backend-owned data/mock-domain.json."
      : "Legacy mode: using frontend mock-data.js.";
  const body = el("div", {}, [
    el("p", {}, [
      el("strong", { text: "Truth-in-integration:" }),
      " Gmail and Outlook are direct connectors. WhatsApp and Messenger are business-only. iMessage requires a user-controlled device bridge. This build is backed by a local /api server with a policy layer (mock connectors, no real OAuth yet).",
    ]),
    el("p", { class: "muted mono", text: `${detail} Preferences (mode/retention toggles) are stored locally (localStorage).` }),
  ]);
  return el("div", { class: "banner" }, [
    body,
    el("button", {
      class: "btn subtle",
      text: "Dismiss",
      onClick: () => setState((st) => ((st.bannerDismissed = true), st)),
    }),
  ]);
}

function ConnectionsView() {
  const domain = getDomain();
  const s = getState();

  const providerOrder = ["gmail", "outlook", "whatsapp", "messenger", "imessage"];
  const connectMode = domain.source.kind;

  const cards = providerOrder.map((k) => {
    const p = Providers[k];
    const conn = domain.connectorsByProvider[k] || s.connections?.[k] || { provider: k, status: "disconnected", display: "Not connected", supportLevel: p.supportLevel };
    const canConnect =
      (connectMode === "api" || connectMode === "legacy-mock") &&
      conn.status !== "connected" &&
      (p.supportLevel === "supported" || p.supportLevel === "limited" || p.bridgeRequired);
    const canDisconnect = (connectMode === "api" || connectMode === "legacy-mock") && conn.status === "connected";
    const title =
      p.supportLevel === "supported"
        ? "Direct connector"
        : p.bridgeRequired
          ? "Bridge required"
          : p.businessOnly
            ? "Business only"
            : "Limited";

    const left = el("div", {}, [
      el("div", { class: "kicker", text: title }),
      el("div", { style: { marginTop: "6px", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" } }, [
        providerBadge(k),
        statusPill(k, conn),
      ]),
      el("div", { style: { marginTop: "10px" } }, capabilityRow(k, conn)),
      el("p", { class: "muted", style: { margin: "10px 0 0 0", fontSize: "13px", lineHeight: "1.35" }, text: p.honestNote }),
      el("p", {
        class: "mono muted",
        style: { margin: "10px 0 0 0", fontSize: "12px" },
        text: `Account: ${conn.display}${conn.lastSyncAt ? `  lastSync:${new Date(conn.lastSyncAt).toLocaleString()}` : ""}`,
      }),
    ]);

    const actions = el("div", { style: { display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "flex-end" } }, [
      canConnect
        ? el("button", {
            class: "btn primary",
            text: p.bridgeRequired ? (connectMode === "legacy-mock" ? "Connect Bridge" : "Connect (bridge)") : "Connect",
            onClick: () => openConnectDialog(k),
          })
        : null,
      canDisconnect
        ? el("button", {
            class: "btn subtle",
            text: "Disconnect",
            onClick: async () => {
              if (connectMode === "legacy-mock") return disconnectSim(k);
              if (connectMode !== "api") return;
              try {
                const res = await fetch(`/api/connectors/${encodeURIComponent(conn.id || k)}/disconnect`, { method: "POST" });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                ensureActivity(`Disconnected ${providerLabel(k)}.`, "warn");
                await refreshDomain();
              } catch (e) {
                ensureActivity(`Disconnect failed (API). ${String(e?.message || e)}`, "warn");
              }
            },
          })
        : null,
      !canConnect && connectMode === "mock-domain"
        ? el("button", {
            class: "btn subtle",
            text: "Connect (API required)",
            onClick: () =>
              openModal(
                "Connect",
                el("p", { text: "You are viewing backend-owned mock domain data. Account connection requires a running backend API and real OAuth/bridge flows." }),
                [],
              ),
          })
        : null,
      el("button", {
        class: "btn subtle",
        text: "Details",
        onClick: () =>
          openModal(
            `${p.label} details`,
            el("div", {}, [
              el("p", { text: p.honestNote }),
            el("p", { class: "muted mono", text: "Capabilities are conservative: OFF until connected. Sync reflects local /api state." }),
              capabilityRow(k, conn),
            ]),
            [],
          ),
      }),
    ]);

    return el("div", { class: "card", style: { gridColumn: "span 6" } }, [
      el("div", { class: "hd" }, [el("h2", { text: p.label })]),
      el("div", { class: "bd" }, [left, el("div", { style: { marginTop: "12px" } }, [actions])]),
    ]);
  });

  const header = el("div", { class: "card", style: { gridColumn: "span 12" } }, [
    el("div", { class: "hd" }, [el("h2", { text: "Connection hub" })]),
    el("div", { class: "bd" }, [
      el("p", {
        class: "muted",
        style: { margin: 0, lineHeight: "1.35" },
        text:
          "Connect sources with honest capability gates. In C2 the UI prefers local /api endpoints, otherwise it reads backend-owned mock domain data.",
      }),
      el("div", { style: { marginTop: "10px" } }, [
        el("div", { class: "trustBlock" }, [
          el("div", { class: "kicker", text: "Trust & data handling" }),
          el("p", { class: "muted", style: { margin: "6px 0 0 0" }, text: "C2 mock mode does not use real OAuth or external provider APIs. Connection status and message actions are local-only, enforced by an integrations policy layer." }),
          el("p", { class: "muted mono", style: { margin: "8px 0 0 0" }, text: "No passwords. No scraping. Business-only gates and bridge-required gates are enforced in the API." }),
        ]),
      ]),
      domain.meta?.error
        ? el("p", { class: "muted mono", style: { marginTop: "10px" }, text: `API note: ${domain.meta.error}` })
        : null,
      el("div", { style: { marginTop: "12px" } }, [
        el("div", { class: "kicker", text: "Provider reality (honest notes)" }),
        el(
          "div",
          { class: "list", style: { marginTop: "8px" } },
          providerOrder.map((k) => {
            const conn = domain.connectorsByProvider[k];
            const note = conn?.requirementNote || Providers[k]?.honestNote || "";
            return el("div", { class: "row staticRow" }, [
              el("div", {}, [
                el("div", { class: "title", text: providerLabel(k) }),
                el("div", { class: "meta", text: note }),
              ]),
              el("div", { class: "right" }, [el("span", { class: "status warn", text: (conn?.supportLevel || Providers[k]?.supportLevel || "limited").toUpperCase() })]),
            ]);
          }),
        ),
      ]),
    ]),
  ]);

  return el("div", { class: "grid fadeIn" }, [header, ...cards]);
}

function openConnectDialog(providerKey) {
  const p = Providers[providerKey];
  const s = getState();
  const domain = getDomain();
  const conn = domain.connectorsByProvider[providerKey] || s.connections?.[providerKey];

  let body = null;
  const actions = [];
  let close = null;

  if (domain.source.kind === "api") {
    const policy = domain.policy.providersById[providerKey] || null;
    const trust = el("div", { class: "trustBlock" }, [
      el("div", { class: "kicker", text: "Trust block" }),
      el("p", { class: "muted", style: { margin: "6px 0 0 0" }, text: policy?.requirementNote || conn?.requirementNote || p.honestNote || "" }),
      policy?.limitations?.length
        ? el("p", { class: "muted", style: { margin: "8px 0 0 0" }, text: `Limitations: ${policy.limitations.join(" ")}` })
        : null,
    ]);

    const accountType = el(
      "select",
      { value: "business" },
      [
        el("option", { value: "business", text: "Business" }),
        el("option", { value: "personal", text: "Personal (likely blocked)" }),
      ],
    );
    const bridgePaired = el("input", { type: "checkbox" });

    body = el("div", {}, [
      el("p", { text: `Connect ${providerLabel(providerKey)} (C2 mock policy).` }),
      trust,
      policy?.prerequisites?.length
        ? el("div", { style: { marginTop: "10px" } }, [
            el("div", { class: "kicker", text: "Prerequisites" }),
            el("div", { class: "list", style: { marginTop: "8px" } }, policy.prerequisites.map((t) => el("div", { class: "row staticRow" }, [el("div", { class: "meta", text: t })]))),
          ])
        : null,
      policy?.consent?.intent?.length
        ? el("div", { style: { marginTop: "10px" } }, [
            el("div", { class: "kicker", text: "What we will request later (intent)" }),
            el("div", { class: "list", style: { marginTop: "8px" } }, policy.consent.intent.map((t) => el("div", { class: "row staticRow" }, [el("div", { class: "meta", text: t })]))),
          ])
        : null,
      (providerKey === "whatsapp" || providerKey === "messenger") ? el("div", { style: { marginTop: "10px" } }, [
        el("div", { class: "field" }, [el("label", { text: "Account type (policy hint)" }), accountType]),
      ]) : null,
      providerKey === "imessage" ? el("div", { style: { marginTop: "10px" } }, [
        el("div", { class: "field" }, [
          el("label", { text: "Bridge paired (policy hint)" }),
          el("div", { class: "mono muted", text: "iMessage remains bridge-gated unless you confirm a paired device." }),
          bridgePaired,
        ]),
      ]) : null,
    ]);
    actions.push(
      el("button", {
        class: "btn primary",
        text: "Start connect",
        onClick: async () => {
          try {
            const payload = {};
            if (providerKey === "whatsapp" || providerKey === "messenger") payload.accountType = accountType.value;
            if (providerKey === "imessage") payload.bridgePaired = !!bridgePaired.checked;
            const res = await fetch(`/api/connectors/${encodeURIComponent(providerKey)}/start`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            ensureActivity(
              json.ok
                ? `Connected ${providerLabel(providerKey)} (mock).`
                : `Connect blocked for ${providerLabel(providerKey)}: ${json.eligibility?.message || json.message || "not eligible"}`,
              json.ok ? "info" : "warn",
            );
            if (!json.ok) {
              openModal(
                "Connect blocked",
                el("div", {}, [
                  el("p", { text: json.eligibility?.message || json.message || "Not eligible." }),
                  json.notes?.length ? el("p", { class: "muted", text: `Notes: ${json.notes.join(" ")}` }) : null,
                ]),
                [],
              );
            }
            close?.();
            await refreshDomain();
          } catch (e) {
            ensureActivity(`Connect start failed (API). ${String(e?.message || e)}`, "warn");
          }
        },
      }),
    );
    close = openModal(`Connect ${providerLabel(providerKey)}`, body, [
      ...actions,
      el("button", { class: "btn subtle", text: "Cancel", onClick: () => close?.() }),
    ]);
    return;
  }

  if (providerKey === "gmail" || providerKey === "outlook") {
    body = el("div", {}, [
      el("p", { text: `${p.label} is a direct connector. In C2, connect is simulated locally (no real OAuth yet).` }),
      el("div", { class: "twoCol" }, [
        el("div", { class: "card" }, [
          el("div", { class: "hd" }, [el("h2", { text: "What would happen in C2" })]),
          el("div", { class: "bd" }, [
            el("p", { class: "muted", text: "OAuth (Authorization Code + PKCE) -> token vault -> initial sync job -> incremental sync." }),
          ]),
        ]),
        el("div", { class: "card" }, [
          el("div", { class: "hd" }, [el("h2", { text: "Scopes (principle)" })]),
          el("div", { class: "bd" }, [
            el("p", { class: "muted", text: "Start with minimal read scopes; request send scopes only when user enables compose." }),
          ]),
        ]),
      ]),
    ]);
    actions.push(
      el("button", {
        class: "btn primary",
        text: "Simulate connect (mock)",
        onClick: () => {
          connectSim(providerKey, "direct");
          close?.();
        },
      }),
    );
  } else if (providerKey === "whatsapp" || providerKey === "messenger") {
    body = el("div", {}, [
      el("p", { text: `${p.label} is business-only. Personal inbox access is not available via a normal “connect” flow.` }),
      el("p", { class: "muted", text: providerKey === "whatsapp" ? "Requires WhatsApp Business Platform (Cloud API) + WABA + phone number." : "Requires a Facebook Page + reviewed permissions + webhooks." }),
      el("div", { class: "card" }, [
        el("div", { class: "hd" }, [el("h2", { text: "Eligibility gate (mock)" })]),
        el("div", { class: "bd" }, [
          el("p", { class: "muted", text: "In real onboarding, we would check/collect business identifiers and guide app review steps." }),
          capabilityRow(providerKey, conn),
        ]),
      ]),
    ]);
    actions.push(
      el("button", {
        class: "btn primary",
        text: "Simulate business connect (mock)",
        onClick: () => {
          connectSim(providerKey, "business");
          close?.();
        },
      }),
    );
  } else if (providerKey === "imessage") {
    const pairingCode = String(Math.floor(100000 + Math.random() * 900000));
    body = el("div", {}, [
      el("p", { text: "iMessage requires a user-controlled device bridge (macOS/iOS). In C2, pairing is represented via policy hints and status only." }),
      el("div", { class: "card" }, [
        el("div", { class: "hd" }, [el("h2", { text: "Pair your bridge (mock)" })]),
        el("div", { class: "bd" }, [
          el("p", { class: "muted", text: "1) Install the bridge app on a Mac. 2) Grant Messages access. 3) Enter this code:" }),
          el("p", { class: "mono", style: { fontSize: "28px", margin: "8px 0 0 0", letterSpacing: "0.12em" }, text: pairingCode }),
          el("p", { class: "muted", style: { marginTop: "10px" }, text: "In C2/C3, the bridge would mutually authenticate and stream events over an encrypted channel." }),
        ]),
      ]),
    ]);
    actions.push(
      el("button", {
        class: "btn primary",
        text: "Simulate paired bridge (mock)",
        onClick: () => {
          connectSim(providerKey, "bridge");
          close?.();
        },
      }),
    );
  } else {
    body = el("p", { text: "Unsupported in this build." });
  }

  close = openModal(`Connect ${p.label}`, body, [
    ...actions,
    el("button", { class: "btn subtle", text: "Cancel", onClick: () => close?.() }),
  ]);
}

function InboxView() {
  const s = getState();
  const domain = getDomain();
  const ui = s.ui.inbox;

  const scopes = [
    { key: "all", label: "All" },
    { key: "unread", label: "Unread" },
    { key: "actionable", label: "Actionable" },
    { key: "setup", label: "Needs setup" },
  ];

  const allConversations = domain.conversations?.length ? domain.conversations : s.conversations;

  const byProviderCount = {};
  for (const c of allConversations) byProviderCount[c.provider] = (byProviderCount[c.provider] || 0) + 1;

  const matchesProvider = (c) => (ui.providerFilter === "all" ? true : c.provider === ui.providerFilter);
  const isActionable = (c) => {
    const conn = domain.connectorsByProvider[c.provider] || s.connections?.[c.provider];
    return !!(conn && conn.status === "connected" && bestCapabilityFlags(c.provider, conn).send);
  };
  const needsSetup = (c) => {
    const conn = domain.connectorsByProvider[c.provider] || s.connections?.[c.provider];
    return !conn || conn.status !== "connected";
  };

  const base = allConversations.filter(matchesProvider);
  const counts = {
    all: base.length,
    unread: base.filter((c) => c.unread).length,
    actionable: base.filter(isActionable).length,
    setup: base.filter(needsSetup).length,
  };

  const left = el("div", { class: "panel" }, [
    el("div", { class: "ph" }, [el("h3", { text: "Scope" }), el("span", { class: "kicker", text: "filters" })]),
    el("div", { class: "pb" }, [
      el(
        "div",
        { class: "chiprow" },
        scopes.map((sc) =>
          el(
            "button",
            {
              class: "chip",
              aria: { pressed: ui.scope === sc.key ? "true" : "false" },
              text: `${sc.label} (${counts[sc.key] ?? 0})`,
              onClick: () =>
                setState((st) => {
                  st.ui.inbox.scope = sc.key;
                  return st;
                }),
            },
            [],
          ),
        ),
      ),
      el("div", { style: { marginTop: "12px" } }, [
        el("div", { class: "field" }, [
          el("label", { text: "Provider" }),
          el("select", {
            value: ui.providerFilter,
            onChange: (e) =>
              setState((st) => {
                st.ui.inbox.providerFilter = e.target.value;
                st.ui.inbox.selectedConversationId = null;
                return st;
              }),
          }, [
            el("option", { value: "all", text: `All providers (${allConversations.length})` }),
            ...Object.keys(Providers).map((k) => el("option", { value: k, text: `${Providers[k].label} (${byProviderCount[k] || 0})` })),
          ]),
        ]),
      ]),
      el("div", { style: { marginTop: "12px" } }, [
        el("button", { class: "btn subtle", text: "Go to Connections", onClick: () => setRoute("connections") }),
      ]),
    ]),
  ]);

  const filtered = allConversations
    .filter(matchesProvider)
    .filter((c) => (ui.scope === "unread" ? c.unread : true))
    .filter((c) => (ui.scope === "actionable" ? isActionable(c) : true))
    .filter((c) => (ui.scope === "setup" ? needsSetup(c) : true))
    .sort((a, b) => b.lastMessageAt - a.lastMessageAt);

  function convoBadge(conv) {
    const conn = domain.connectorsByProvider[conv.provider] || s.connections?.[conv.provider];
    if (!conn || conn.status !== "connected") {
      if (conn?.status === "pending") return el("span", { class: "status warn", text: "PENDING" });
      if (conn?.status === "needs_reauth") return el("span", { class: "status warn", text: "NEEDS RE-AUTH" });
      if (conn?.status === "error") return el("span", { class: "status bad", text: "ERROR" });
      // Prefer provider-specific language.
      const st = providerStatus(conv.provider, conn || {});
      return el("span", { class: st.cls, text: st.text });
    }
    if (conv.actionability === "reply-here") return el("span", { class: "status ok", text: "REPLY HERE" });
    if (conv.actionability === "bridge-required") return el("span", { class: "status warn", text: "BRIDGE REQUIRED" });
    if (conv.actionability === "business-only") return el("span", { class: "status warn", text: "BUSINESS FLOW" });
    return el("span", { class: "status warn", text: "VIEW ONLY" });
  }

  const list = el("div", { class: "panel" }, [
    el("div", { class: "ph" }, [
      el("h3", { text: "Unified inbox" }),
      el("span", { class: "kicker", text: `${filtered.length} threads` }),
    ]),
    el("div", { class: "pb" }, [
      el(
        "div",
        { class: "list", aria: { label: "Conversations" } },
        filtered.map((c) => {
          const selected = ui.selectedConversationId === c.id;
          return el(
            "button",
            {
              class: "row",
              type: "button",
              aria: { current: selected ? "true" : "false" },
              onClick: () =>
                setState((st) => {
                  st.ui.inbox.selectedConversationId = c.id;
                  return st;
                }),
            },
            [
              el("div", {}, [
                el("div", { class: "title", text: c.title }),
                el("div", { class: "meta", text: `${c.participants.join(" • ")}  ·  ${c.snippet}` }),
                el("div", { style: { marginTop: "8px" } }, [providerBadge(c.provider, c.unread ? "unread" : "")]),
              ]),
              el("div", { class: "right" }, [
                el("div", { class: "meta", text: fmtTime(c.lastMessageAt) }),
                convoBadge(c),
              ]),
            ],
          );
        }),
      ),
    ]),
  ]);

  const selectedId = ui.selectedConversationId || filtered[0]?.id || null;
  const conv = selectedId ? allConversations.find((c) => c.id === selectedId) : null;
  const conn = conv ? (domain.connectorsByProvider[conv.provider] || s.connections?.[conv.provider]) : null;
  const msgs = conv ? (domain.messagesByConversationId[conv.id] || s.messages?.[conv.id] || []) : [];

  if (conv && !domain.messagesByConversationId[conv.id] && domain.source.kind === "api" && !_messageLoadsInFlight.has(conv.id)) {
    // Lazy load messages when in API mode; mock-domain already provides them.
    _messageLoadsInFlight.add(conv.id);
    loadConversationMessages(conv.id).catch(() => {}).finally(() => _messageLoadsInFlight.delete(conv.id));
  }

  const detail = el("div", { class: "panel detailPanel" }, [
    el("div", { class: "ph" }, [
      el("h3", { text: conv ? "Conversation" : "Select a thread" }),
      conv ? providerBadge(conv.provider) : el("span", { class: "kicker", text: "detail" }),
    ]),
    el("div", { class: "pb" }, [
      conv
        ? el("div", {}, [
            el("div", { class: "kicker", text: "Participants" }),
            el("div", { style: { marginTop: "4px" }, text: conv.participants.join(", ") }),
            el("div", { style: { marginTop: "10px" } }, [
              el("div", { class: "kicker", text: "Actionability" }),
              el("p", {
                class: "muted",
                style: { margin: "6px 0 0 0" },
                text:
                  conn?.status !== "connected"
                    ? Providers[conv.provider]?.bridgeRequired
                      ? "Bridge not connected. Pair a device bridge to read/send iMessage."
                      : Providers[conv.provider]?.businessOnly
                        ? "Not connected. This source requires a business/Page integration."
                        : "Not connected. Connect this provider to enable actions (where supported)."
                    : conv.actionability === "reply-here"
                      ? "You can reply from here (mock send)."
                      : conv.actionability === "business-only"
                        ? "Send is valid only for business/Page integrations."
                        : "iMessage actions require a paired device bridge.",
              }),
            ]),
            el("div", { style: { marginTop: "12px" } }, [
              el("div", { class: "kicker", text: "Timeline" }),
              el(
                "div",
                { class: "list", style: { marginTop: "8px" } },
                msgs.map((m) =>
                  el("div", { class: "msg" }, [
                    el("div", { class: "providerBadge", style: { padding: "6px 10px" } }, [
                      el("span", { class: "swatch", style: { background: providerHue(conv.provider) } }),
                      el("span", { class: "mono", text: m.direction === "out" ? "OUT" : "IN" }),
                    ]),
                    el("div", { class: "bubble" }, [
                      el("div", { class: "who", text: `${m.who} · ${new Date(m.at).toLocaleString()}` }),
                      el("div", { class: "txt", text: m.text }),
                    ]),
                  ]),
                ),
              ),
            ]),
            Composer(conv, conn),
          ])
        : el("p", { class: "muted", text: "Pick a conversation to view details." }),
    ]),
  ]);

  return el("div", { class: "split fadeIn" }, [left, list, detail]);
}

function Composer(conv, conn) {
  const s = getState();
  const domain = getDomain();
  const canSend =
    conn?.status === "connected" &&
    bestCapabilityFlags(conv.provider, conn).send === true &&
    (conv.actionability === "reply-here" || conv.actionability === "business-only");
  const canActuallySend = canSend && domain.source.kind === "api";

  if (!canSend || !canActuallySend) {
    const why =
      conn?.status !== "connected"
        ? conn?.status === "pending"
          ? "Connection is pending. Finish the connect prerequisites before sending."
          : conn?.status === "needs_reauth"
            ? "Re-auth required. Reconnect this provider to enable sending."
            : conn?.status === "error"
              ? `Connection blocked. ${conn?.error ? String(conn.error) : "Review the provider requirements."}`
              : "Not connected. Connect this provider to enable send (where supported)."
        : conv.provider === "imessage"
          ? "Real iMessage sync/send requires a signed local companion and is not implemented in this web UI."
          : conv.actionability === "bridge-required"
            ? "iMessage requires a paired device bridge."
          : !canActuallySend
            ? "Send is disabled until a real backend API exists (this view is read-only in mock-domain mode)."
            : "This provider is gated; send is only valid for supported business/Page accounts.";
    return el("div", { class: "composer" }, [
      el("div", { class: "banner", style: { marginTop: "10px" } }, [
        el("div", {}, [
          el("p", {}, [el("strong", { text: "Composer disabled." }), " ", why]),
          el("p", { class: "muted mono", text: "The UI never implies send capability when it isn’t real." }),
        ]),
        el("button", { class: "btn subtle", text: "Connections", onClick: () => setRoute("connections") }),
      ]),
    ]);
  }

  const ta = el("textarea", { placeholder: "Type a reply..." });
  const sendBtn = el("button", {
    class: "btn primary",
    text: "Send",
    onClick: async () => {
      const text = String(ta.value || "").trim();
      if (!text) return;
      try {
        const res = await fetch(`/api/conversations/${encodeURIComponent(conv.id)}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ bodyText: text }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        ensureActivity(`Sent message via ${providerLabel(conv.provider)}.`, "info");
        ta.value = "";
        await loadConversationMessages(conv.id);
        await refreshDomain();
      } catch (e) {
        ensureActivity(`Send failed (API). ${String(e?.message || e)}`, "warn");
      }
    },
  });

  return el("div", { class: "composer" }, [
    el("div", { class: "kicker", text: "Reply" }),
    el("div", { style: { marginTop: "8px" } }, [ta]),
    el("div", { class: "actions" }, [
      el("span", { class: "mono muted", text: "API mode only. In mock-domain mode this is read-only." }),
      el("div", { style: { display: "flex", gap: "10px" } }, [
        el("button", { class: "btn subtle", text: "Attach (disabled)", title: "Attachment upload is not implemented yet." }),
        sendBtn,
      ]),
    ]),
  ]);
}

function SearchView() {
  const s = getState();
  const domain = getDomain();
  const q = s.ui.search.q.trim().toLowerCase();
  const provider = s.ui.search.provider;
  const hasAtt = s.ui.search.hasAttachments;

  // C2: prefer backend search endpoint when API is present.
  const allConvs = domain.conversations?.length ? domain.conversations : s.conversations;
  const convById = new Map(allConvs.map((c) => [c.id, c]));
  const apiPreferred = domain.source.kind === "api";
  const localFallback = () => {
    const allMessages = [];
    const messagesByConversationId = domain.messagesByConversationId && Object.keys(domain.messagesByConversationId).length
      ? domain.messagesByConversationId
      : s.messages;
    for (const [cid, msgs] of Object.entries(messagesByConversationId || {})) {
      const conv = convById.get(cid);
      if (!conv) continue;
      for (const m of msgs) allMessages.push({ conversationId: cid, provider: conv.provider, at: m.at, snippet: (m.text || "").slice(0, 200) });
    }
    return allMessages
      .filter((r) => (provider === "all" ? true : r.provider === provider))
      .filter((r) => (q ? String(r.snippet || "").toLowerCase().includes(q) : true))
      .sort((a, b) => b.at - a.at)
      .slice(0, 60);
  };

  let results = null;
  if (apiPreferred && q) {
    // Fire-and-forget; store into state is overkill for this UI. Keep it local.
    // We'll request results on render and rely on Refresh / user edits to rerun.
  }
  // Minimal caching to avoid spamming the API while typing.
  const cacheKey = `${provider}|${q}`;
  const cached = s.ui.search._cache && s.ui.search._cache.key === cacheKey ? s.ui.search._cache.value : null;
  results = cached;
  if (!results) {
    results = localFallback();
    if (apiPreferred && q) {
      searchMessages({ q, provider }).then((hits) => {
        if (!Array.isArray(hits)) return;
        setState((st) => {
          st.ui.search._cache = { key: cacheKey, value: hits };
          return st;
        });
      }).catch(() => {});
    } else {
      setState((st) => {
        st.ui.search._cache = { key: cacheKey, value: results };
        return st;
      });
    }
  }

  const searchBar = el("div", { class: "card", style: { gridColumn: "span 12" } }, [
    el("div", { class: "hd" }, [el("h2", { text: "Search" })]),
    el("div", { class: "bd" }, [
      el("div", { class: "twoCol" }, [
        el("div", { class: "field" }, [
          el("label", { text: "Query" }),
          el("input", {
            value: s.ui.search.q,
            placeholder: "Search message text (mock)...",
            onInput: (e) =>
              setState((st) => {
                st.ui.search.q = e.target.value;
                return st;
              }),
          }),
        ]),
        el("div", { class: "field" }, [
          el("label", { text: "Provider" }),
          el(
            "select",
            {
              value: provider,
              onChange: (e) =>
                setState((st) => {
                  st.ui.search.provider = e.target.value;
                  return st;
                }),
            },
            [el("option", { value: "all", text: "All providers" }), ...Object.keys(Providers).map((k) => el("option", { value: k, text: Providers[k].label }))],
          ),
        ]),
      ]),
      el("div", { style: { marginTop: "10px" } }, [
        (() => {
          const scope = searchScopeSummary();
          const base = `Scope: ${provider === "all" ? "all providers" : Providers[provider].label}${q ? ` · query:\"${q}\"` : ""}`;
          return el("span", { class: "mono muted", title: scope.title, text: `${base} · ${scope.text}` });
        })(),
      ]),
    ]),
  ]);

  const list = el(
    "div",
    { class: "card", style: { gridColumn: "span 12" } },
    [
      el("div", { class: "hd" }, [el("h2", { text: `Results (${results.length})` })]),
      el("div", { class: "bd" }, [
        apiPreferred && hasAtt === "yes"
          ? el("p", { class: "muted mono", style: { marginTop: 0 }, text: "Note: attachment-only filtering is not wired for /api/search/messages yet." })
          : null,
        results.length
          ? el(
              "div",
              { class: "list", aria: { label: "Search results" } },
              results.map((hit) =>
                el(
                  "button",
                  {
                    class: "row",
                    type: "button",
                    onClick: () => {
                      setState((st) => {
                        st.ui.inbox.selectedConversationId = hit.conversationId;
                        return st;
                      });
                      setRoute("inbox");
                    },
                  },
                  [
                    el("div", {}, [
                      el("div", { class: "title", text: convById.get(hit.conversationId)?.title || "Conversation" }),
                      el("div", { class: "meta", text: new Date(hit.at).toLocaleString() }),
                      el("div", { style: { marginTop: "8px" } }, [providerBadge(hit.provider)]),
                      el("div", { style: { marginTop: "6px" }, text: hit.snippet }),
                    ]),
                    el("div", { class: "right" }, [el("div", { class: "meta", text: fmtTime(hit.at) })]),
                  ],
                ),
              ),
            )
          : el("p", { class: "muted", text: "No matches found." }),
      ]),
    ],
  );

  return el("div", { class: "grid fadeIn" }, [searchBar, list]);
}

function ActivityView() {
  const s = getState();
  const domain = getDomain();
  const connectors = Object.values(domain.connectorsByProvider || {});
  const connRows = connectors.map((c) =>
    el("div", { class: "row staticRow" }, [
      el("div", {}, [
        el("div", { class: "title", text: providerLabel(c.provider) }),
        el("div", { class: "meta", text: c.display }),
        el("div", { style: { marginTop: "8px" } }, [statusPill(c.provider, c)]),
        el("div", { style: { marginTop: "8px" } }, [capabilityRow(c.provider, c)]),
        c.syncState
          ? el("div", { class: "meta", style: { marginTop: "6px" }, text: `sync:${c.syncState.status}  last:${c.syncState.lastSuccessfulSyncAt || "?"}` })
          : null,
      ]),
      el("div", { class: "right" }, [
        el("div", { class: "meta", text: c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : "never synced" }),
        el("button", {
          class: "btn subtle",
          text: "Mock sync",
          onClick: () => {
            ensureActivity(`Sync action is UI-only in C2 until a real API exists. (${providerLabel(c.provider)})`, "warn");
          },
        }),
      ]),
    ]),
  );

  const mergedActivity = []
    .concat(domain.activity || [])
    .concat(s.activity || [])
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, 40);

  const events = el("div", { class: "list", aria: { live: "polite", relevant: "additions text" } }, [
    ...mergedActivity.map((a) =>
      el("div", { class: "row staticRow" }, [
        el("div", {}, [
          el("div", { class: "title", text: a.text }),
          el("div", { class: "meta", text: new Date(a.at).toLocaleString() }),
        ]),
        el("div", { class: "right" }, [
          el("span", { class: "status " + (a.level === "warn" ? "warn" : a.level === "error" ? "bad" : "ok"), text: a.level.toUpperCase() }),
        ]),
      ]),
    ),
  ]);

  return el("div", { class: "grid fadeIn" }, [
    el("div", { class: "card", style: { gridColumn: "span 12" } }, [
      el("div", { class: "hd" }, [el("h2", { text: "Sync health" })]),
      el("div", { class: "bd" }, [el("div", { class: "list" }, connRows)]),
    ]),
    el("div", { class: "card", style: { gridColumn: "span 12" } }, [
      el("div", { class: "hd" }, [el("h2", { text: "Event log" })]),
      el("div", { class: "bd" }, [events]),
    ]),
  ]);
}

function SettingsView() {
  const s = getState();
  const st = s.settings;

  const modeSelect = el(
    "select",
    {
      value: st.mode,
      onChange: (e) =>
        setState((x) => {
          x.settings.mode = e.target.value;
          return x;
        }),
    },
    [el("option", { value: "unified", text: "Unified inbox" }), el("option", { value: "readonly", text: "Read-only archive" })],
  );

  const retention = el("input", {
    type: "number",
    min: "1",
    max: "3650",
    value: String(st.retentionDays),
    onInput: (e) =>
      setState((x) => {
        x.settings.retentionDays = Math.max(1, Math.min(3650, Number(e.target.value || "90")));
        return x;
      }),
  });

  const toggle = (key, label, note) =>
    el("div", { class: "row" }, [
      el("div", {}, [el("div", { class: "title", text: label }), el("div", { class: "meta", text: note })]),
      el("div", { class: "right" }, [
        el("button", {
          class: "btn subtle",
          text: st[key] ? "ON" : "OFF",
          onClick: () =>
            setState((x) => {
              x.settings[key] = !x.settings[key];
              return x;
            }),
        }),
      ]),
    ]);

  return el("div", { class: "grid fadeIn" }, [
    el("div", { class: "card", style: { gridColumn: "span 12" } }, [
      el("div", { class: "hd" }, [el("h2", { text: "Data & privacy" })]),
      el("div", { class: "bd" }, [
        el("p", { class: "muted", style: { margin: "0 0 12px 0" }, text: "Local preferences for this C2 demo. As real OAuth/connectors ship, these must match backend behavior and disclosures." }),
        el("p", {
          class: "muted mono",
          style: { margin: "0 0 12px 0" },
          text: "Note: this UI stores preferences and small caches in your browser localStorage. Message/conversation data comes from the local /api server.",
        }),
        el("div", { class: "twoCol" }, [
          el("div", { class: "field" }, [el("label", { text: "Mode" }), modeSelect]),
          el("div", { class: "field" }, [el("label", { text: "Retention (days)" }), retention]),
        ]),
        el("div", { style: { marginTop: "12px" } }, [
          toggle("storeBodies", "Store message bodies", "If OFF, only metadata/snippets should be stored server-side."),
          toggle("storeAttachments", "Store attachments", "If OFF, fetch on demand and avoid permanent storage."),
          toggle("redactInLogs", "Redact content in logs", "Prevents accidental leakage in server logs and crash reports."),
        ]),
        el("div", { style: { marginTop: "12px", display: "flex", gap: "10px", flexWrap: "wrap" } }, [
          el("button", {
            class: "btn subtle",
            text: "Export (mock)",
            onClick: () =>
              openModal(
                "Export",
                el("p", { text: "Export is not implemented yet. When added, export must match retention and what-we-store disclosures." }),
                [],
              ),
          }),
          el("button", {
            class: "btn subtle",
            text: "Delete data (mock)",
            onClick: () =>
              openModal(
                "Delete",
                el("p", { text: "Deletion is not implemented yet. When added, disconnect/delete semantics must be real and testable." }),
                [],
              ),
          }),
        ]),
      ]),
    ]),
    el("div", { class: "card", style: { gridColumn: "span 12" } }, [
      el("div", { class: "hd" }, [el("h2", { text: "Reset" })]),
      el("div", { class: "bd" }, [
        el("p", { class: "muted", style: { marginTop: 0 }, text: "Reset the local UI state back to defaults." }),
        el("button", {
          class: "btn primary",
          text: "Reset local state",
          onClick: () => {
            localStorage.removeItem("godmode_comms_ui_v1");
            location.reload();
          },
        }),
      ]),
    ]),
  ]);
}

function View(routeKey) {
  if (routeKey === "connections") return ConnectionsView();
  if (routeKey === "search") return SearchView();
  if (routeKey === "activity") return ActivityView();
  if (routeKey === "settings") return SettingsView();
  return InboxView();
}

function render() {
  const app = document.getElementById("app");
  if (!app) return;

  const s = getState();
  const routeKey = routeFromHash();
  if (s.ui.route !== routeKey) {
    setState((st) => {
      st.ui.route = routeKey;
      return st;
    });
  }

  app.innerHTML = "";
  const frame = el("div", { class: "frame" }, [
    Topbar(routeKey),
    el("div", { class: "main" }, [Banner(), el("div", { style: { height: "12px" } }), View(routeKey)]),
  ]);
  app.appendChild(frame);
}

window.addEventListener("hashchange", () => render());
subscribe(() => render());
subscribeDomain(() => render());
refreshDomain().catch(() => {});
render();
