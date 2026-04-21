---
name: components
description: >
  Copy-paste CSS and JSX patterns for every common UI component. Use whenever
  implementing specific interface elements: avatars, chat bubbles, inputs,
  buttons, cards, tabs, navigation, notifications, status indicators, and more.
version: 1.0
---

# Components Skill

Every component must be designed for all its states — not just the happy path.
Default, hover, active, focused, disabled, loading, error, and empty.
Copy these patterns as starting points, then adapt to the aesthetic direction
defined in `frontend-design/SKILL.md`.

---

## Avatar / Agent Icon

```css
/* Squircle avatar — for agents, AI entities */
.avatar-agent {
  width: 36px; height: 36px;
  border-radius: 10px;
  display: flex; align-items: center; justify-content: center;
  font-size: 17px;
  flex-shrink: 0;
  position: relative;
  background: var(--bg-sunken);
}

/* Circle avatar — for humans, users */
.avatar-user {
  width: 36px; height: 36px;
  border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 13px;
  font-weight: 600;
  color: white;
  background: var(--text-2);
  flex-shrink: 0;
  position: relative;
}

/* Status dot — overlaid bottom-right of avatar */
.avatar-status {
  position: absolute;
  bottom: -2px; right: -2px;
  width: 10px; height: 10px;
  border-radius: 50%;
  border: 2px solid var(--bg-surface); /* creates cut-out effect */
}

.avatar-status.online  { background: var(--success); }
.avatar-status.busy    { background: var(--warning); }
.avatar-status.idle    { background: var(--text-3); }
.avatar-status.error   { background: var(--error); }

/* Unread badge — overlaid top-right */
.avatar-badge {
  position: absolute;
  top: -4px; right: -4px;
  min-width: 18px; height: 18px;
  padding: 0 4px;
  background: var(--error);
  color: white;
  font-size: 10px;
  font-weight: 700;
  border-radius: 9px;
  display: flex; align-items: center; justify-content: center;
  border: 2px solid var(--bg-surface);
  animation: badge-pop 0.3s cubic-bezier(0.34,1.56,0.64,1) both;
}

@keyframes badge-pop {
  from { transform: scale(0); }
  60%  { transform: scale(1.2); }
  to   { transform: scale(1); }
}
```

---

## Chat Bubbles

```css
.message-group {
  display: flex;
  flex-direction: column;
  max-width: 80%;
  gap: 2px;
  animation: fade-up 0.22s cubic-bezier(0,0,0.2,1) both;
}

.message-group.agent { align-self: flex-start; align-items: flex-start; }
.message-group.user  { align-self: flex-end;   align-items: flex-end; }

/* Agent bubble — neutral, reads as received */
.bubble-agent {
  padding: 9px 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: 16px 16px 16px 4px; /* bottom-left flat */
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--text-1);
}

/* User bubble — accented, reads as sent */
.bubble-user {
  padding: 9px 14px;
  background: var(--accent);
  color: var(--accent-text);
  border-radius: 16px 16px 4px 16px; /* bottom-right flat */
  font-size: 13.5px;
  line-height: 1.55;
}

/* Message metadata */
.message-meta {
  display: flex; align-items: center; gap: 6px;
  font-size: 11px;
  color: var(--text-3);
  padding: 0 4px;
  margin-bottom: 3px;
}

.message-group.user .message-meta { flex-direction: row-reverse; }

.message-sender { font-weight: 600; color: var(--text-2); }
.message-time   { font-size: 10.5px; color: var(--text-3); }

/* Typing indicator */
.typing-indicator {
  display: flex; align-items: center; gap: 3px;
  padding: 10px 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: 16px 16px 16px 4px;
  width: fit-content;
}

.typing-dot {
  width: 4px; height: 4px;
  border-radius: 50%;
  background: var(--text-3);
  animation: typing-bounce 1.2s ease infinite;
}
.typing-dot:nth-child(2) { animation-delay: 0.2s; }
.typing-dot:nth-child(3) { animation-delay: 0.4s; }

@keyframes typing-bounce {
  0%, 60%, 100% { transform: translateY(0); opacity: 0.7; }
  30%           { transform: translateY(-5px); opacity: 1; }
}
```

---

## Input Fields

```css
/* Base input */
.input {
  width: 100%;
  padding: 9px 13px;
  background: var(--bg-sunken);
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: 13.5px;
  color: var(--text-1);
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}

.input:hover   { border-color: var(--border-strong); }

.input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
  background: var(--bg-surface);
}

.input::placeholder { color: var(--text-4); }

.input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Error state */
.input.error {
  border-color: var(--error);
  box-shadow: 0 0 0 3px var(--error-bg);
}

/* Textarea */
.textarea {
  /* All input styles, plus: */
  resize: vertical;
  min-height: 80px;
  line-height: 1.55;
}

.textarea.no-resize { resize: none; }

/* Input with icon or prefix */
.input-wrap {
  position: relative;
  display: flex; align-items: center;
}

.input-icon {
  position: absolute;
  left: 10px;
  color: var(--text-3);
  font-size: 14px;
  pointer-events: none;
}

.input-with-icon { padding-left: 34px; }

/* Input label */
.input-label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 5px;
  letter-spacing: 0.01em;
}

/* Input error message */
.input-error-msg {
  font-size: 11.5px;
  color: var(--error);
  margin-top: 4px;
  display: flex; align-items: center; gap: 4px;
}
```

---

## Buttons

```css
/* Base button reset */
.btn {
  display: inline-flex; align-items: center; justify-content: center;
  gap: 6px;
  padding: 8px 16px;
  border: none;
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.15s ease;
  position: relative;
  overflow: hidden;
}

/* Primary — accent filled */
.btn-primary {
  background: var(--accent);
  color: var(--accent-text);
  box-shadow: var(--shadow-sm);
}

.btn-primary:hover {
  background: var(--accent-hover);
  transform: translateY(-1px);
  box-shadow: var(--shadow-md);
}

.btn-primary:active { transform: translateY(0); box-shadow: var(--shadow-sm); }

/* Secondary — outlined */
.btn-secondary {
  background: transparent;
  color: var(--text-1);
  border: 1.5px solid var(--border-strong);
}

.btn-secondary:hover {
  background: var(--bg-sunken);
  border-color: var(--text-3);
}

/* Ghost — minimal */
.btn-ghost {
  background: transparent;
  color: var(--text-2);
}

.btn-ghost:hover {
  background: var(--bg-sunken);
  color: var(--text-1);
}

/* Destructive */
.btn-destructive {
  background: var(--error);
  color: white;
}

.btn-destructive:hover { filter: brightness(0.9); }

/* Icon button */
.btn-icon {
  width: 32px; height: 32px;
  padding: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  border: 1px solid transparent;
}

.btn-icon:hover {
  background: var(--bg-sunken);
  border-color: var(--border);
  color: var(--text-1);
}

/* Disabled state */
.btn:disabled,
.btn.disabled {
  opacity: 0.45;
  cursor: not-allowed;
  transform: none !important;
  pointer-events: none;
}

/* Loading state */
.btn.loading { cursor: wait; }
.btn.loading::after {
  content: '';
  width: 12px; height: 12px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  margin-left: 6px;
}

@keyframes spin { to { transform: rotate(360deg); } }

/* Send button variant */
.btn-send {
  padding: 8px 14px;
  background: var(--accent);
  color: var(--accent-text);
  border-radius: var(--radius-sm);
  font-size: 13px;
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.btn-send:hover {
  filter: brightness(0.9);
  transform: translateY(-1px);
  box-shadow: var(--shadow-md);
}
```

---

## Cards

```css
.card {
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 20px;
  transition: box-shadow 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
  box-shadow: var(--shadow-sm);
}

/* Clickable card */
.card-interactive {
  cursor: pointer;
}

.card-interactive:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}

.card-interactive:active { transform: translateY(0); }

/* Active/selected card */
.card.selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg), var(--shadow-sm);
}

/* Card subcomponents */
.card-header {
  display: flex; align-items: center; justify-content: space-between;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 16px;
}

.card-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-1);
}

.card-subtitle {
  font-size: 12px;
  color: var(--text-3);
  margin-top: 2px;
}
```

---

## Navigation — Sidebar

```css
.sidebar {
  width: 240px;
  flex-shrink: 0;
  background: var(--bg-surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* Nav section label */
.nav-section-label {
  padding: 6px 16px 4px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-3);
}

/* Nav item */
.nav-item {
  display: flex; align-items: center;
  gap: 10px;
  padding: 6px 16px;
  min-height: 34px;
  cursor: pointer;
  border-radius: 0;
  position: relative;
  transition: background 0.12s ease, color 0.12s ease;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 500;
}

.nav-item:hover { background: var(--bg-sunken); color: var(--text-1); }

/* Active state — left accent bar */
.nav-item.active {
  background: var(--accent-bg);
  color: var(--accent);
  font-weight: 600;
}

.nav-item.active::before {
  content: '';
  position: absolute;
  left: 0; top: 4px; bottom: 4px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--accent);
}

.nav-item-icon  { font-size: 15px; width: 20px; text-align: center; flex-shrink: 0; }
.nav-item-label { flex: 1; }

/* Compact icon-only sidebar */
.sidebar-icon-rail {
  width: 56px;
  align-items: center;
  padding: 12px 0;
  gap: 4px;
}

.nav-icon-btn {
  width: 40px; height: 40px;
  border-radius: 12px;
  display: flex; align-items: center; justify-content: center;
  font-size: 18px;
  cursor: pointer;
  border: 1px solid transparent;
  background: transparent;
  transition: all 0.15s ease;
  position: relative;
}

.nav-icon-btn:hover { background: var(--bg-sunken); border-color: var(--border); }
.nav-icon-btn.active { background: var(--accent-bg); border-color: var(--accent-border); }
```

---

## Tabs

```css
.tabs-bar {
  display: flex; align-items: center;
  border-bottom: 1px solid var(--border);
  padding: 0 16px;
  gap: 0;
  overflow-x: auto;
}

.tabs-bar::-webkit-scrollbar { height: 0; }

.tab {
  display: flex; align-items: center; gap: 6px;
  padding: 10px 16px;
  border-bottom: 2px solid transparent;
  color: var(--text-3);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.tab:hover { color: var(--text-1); }

.tab.active {
  color: var(--accent);
  border-bottom-color: var(--accent);
  font-weight: 600;
}

/* Pill tab variant */
.tabs-pills {
  display: flex; gap: 4px;
  background: var(--bg-sunken);
  padding: 4px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
}

.tab-pill {
  padding: 6px 16px;
  border-radius: calc(var(--radius) - 2px);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  background: transparent;
  border: none;
  color: var(--text-3);
  transition: all 0.15s ease;
  font-family: inherit;
}

.tab-pill:hover { color: var(--text-1); }
.tab-pill.active { background: var(--accent); color: var(--accent-text); }
```

---

## Notification / Alert Banners

```css
/* Inline notification */
.notification {
  display: flex; gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  border: 1px solid;
  animation: notif-in 0.3s cubic-bezier(0.34,1.56,0.64,1) both;
  cursor: pointer;
  transition: filter 0.15s ease;
}

.notification:hover { filter: brightness(0.97); }

.notification.info    { background: var(--info-bg);    border-color: var(--info-border);    color: var(--info); }
.notification.success { background: var(--success-bg); border-color: var(--success-border); color: var(--success); }
.notification.warning { background: var(--warning-bg); border-color: var(--warning-border); color: var(--warning); }
.notification.error   { background: var(--error-bg);   border-color: var(--error-border);   color: var(--error); }

.notification-icon  { font-size: 14px; flex-shrink: 0; margin-top: 1px; }
.notification-title { font-size: 13px; font-weight: 700; margin-bottom: 2px; }
.notification-body  { font-size: 12px; opacity: 0.8; line-height: 1.4; }

@keyframes notif-in {
  from { opacity: 0; transform: translateX(-10px) scale(0.97); }
  to   { opacity: 1; transform: translateX(0) scale(1); }
}

/* Live attention dot */
.live-dot {
  width: 6px; height: 6px;
  border-radius: 50%;
  background: currentColor;
  animation: pulse-dot 1.5s ease-in-out infinite;
  flex-shrink: 0;
}

@keyframes pulse-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50%       { opacity: 0.4; transform: scale(0.8); }
}
```

---

## Status Indicators

```css
/* Status badge */
.status-badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 3px 8px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid;
}

.status-badge.online  { background: var(--success-bg); border-color: var(--success-border); color: var(--success); }
.status-badge.busy    { background: var(--warning-bg); border-color: var(--warning-border); color: var(--warning); }
.status-badge.offline { background: var(--bg-sunken);  border-color: var(--border);         color: var(--text-3); }
.status-badge.error   { background: var(--error-bg);   border-color: var(--error-border);   color: var(--error); }

/* Status dot only */
.status-dot {
  width: 8px; height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.status-dot.online  { background: var(--success); box-shadow: 0 0 0 2px var(--success-bg); }
.status-dot.busy    { background: var(--warning); }
.status-dot.offline { background: var(--text-4); }

/* Pulsing online indicator */
.status-dot.online.live {
  animation: pulse-online 2s ease-in-out infinite;
}

@keyframes pulse-online {
  0%, 100% { box-shadow: 0 0 0 0 rgba(var(--success-rgb), 0.4); }
  50%       { box-shadow: 0 0 0 6px rgba(var(--success-rgb), 0); }
}
```

---

## Empty States

```css
.empty-state {
  display: flex; flex-direction: column;
  align-items: center; justify-content: center;
  gap: 12px;
  padding: 48px 32px;
  text-align: center;
}

.empty-state-icon {
  width: 56px; height: 56px;
  border-radius: 16px;
  background: var(--bg-sunken);
  border: 1px solid var(--border);
  display: flex; align-items: center; justify-content: center;
  font-size: 26px;
  margin-bottom: 4px;
}

.empty-state-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-1);
  letter-spacing: -0.01em;
}

.empty-state-body {
  font-size: 13px;
  color: var(--text-3);
  max-width: 280px;
  line-height: 1.6;
}

/* Always include a CTA */
.empty-state-cta {
  margin-top: 4px;
}
```

---

## Skeleton Loading

```css
.skeleton {
  background: linear-gradient(
    90deg,
    var(--bg-sunken) 25%,
    var(--bg-raised) 50%,
    var(--bg-sunken) 75%
  );
  background-size: 1200px 100%;
  animation: shimmer 1.6s linear infinite;
  border-radius: var(--radius-sm);
}

@keyframes shimmer {
  0%   { background-position: -600px 0; }
  100% { background-position:  600px 0; }
}

/* Common skeleton shapes */
.skeleton-text  { height: 14px; border-radius: 4px; }
.skeleton-title { height: 22px; border-radius: 6px; }
.skeleton-avatar { width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0; }
.skeleton-circle { border-radius: 50%; }
```

---

## Pinned / Highlighted Banner

```css
.pinned-banner {
  display: flex; align-items: center; gap: 8px;
  padding: 7px 16px;
  background: var(--warning-bg);
  border-bottom: 1px solid var(--warning-border);
  font-size: 12px;
  color: var(--text-2);
  flex-shrink: 0;
}

.pinned-banner-icon { flex-shrink: 0; font-size: 11px; }
.pinned-banner-text { flex: 1; line-height: 1.3; }
.pinned-banner-text strong { color: var(--text-1); font-weight: 600; }
.pinned-banner-close { cursor: pointer; color: var(--text-3); font-size: 11px; }
.pinned-banner-close:hover { color: var(--text-1); }
```

---

## Quick Action Chips

```css
.quick-actions {
  display: flex; gap: 6px;
  padding: 6px 16px 4px;
  overflow-x: auto;
}

.quick-actions::-webkit-scrollbar { height: 0; }

.qa-chip {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 5px 12px;
  background: var(--bg-sunken);
  border: 1px solid var(--border);
  border-radius: 20px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-2);
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.qa-chip:hover {
  background: var(--accent-bg);
  border-color: var(--accent-border);
  color: var(--accent);
}
```

---

## Date / Section Separators

```css
.date-separator {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 0;
  color: var(--text-4);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  user-select: none;
}

.date-separator::before,
.date-separator::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--border);
}
```

---

## Formatting Toolbar (rich text input)

```css
.format-toolbar {
  display: flex; align-items: center; gap: 2px;
  padding: 5px 10px;
  border-bottom: 1px solid var(--border);
}

.fmt-btn {
  width: 26px; height: 26px;
  border-radius: 5px;
  background: transparent;
  border: none;
  color: var(--text-3);
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  font-size: 13px;
  font-weight: 700;
  font-family: inherit;
  transition: all 0.12s ease;
}

.fmt-btn:hover { background: var(--bg-sunken); color: var(--text-1); }
.fmt-btn.active { background: var(--accent-bg); color: var(--accent); }

.fmt-separator {
  width: 1px; height: 16px;
  background: var(--border);
  margin: 0 4px;
  flex-shrink: 0;
}
```