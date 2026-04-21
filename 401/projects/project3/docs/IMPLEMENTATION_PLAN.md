# Implementation Plan

## Goal
Build a demo-first social media web app in React with full feature coverage:
- Auth (demo account sign in/register)
- Profiles (view/edit)
- Feed (create posts)
- Likes and comments
- Direct messages
- Notifications

## Current Baseline
- Vite + React scaffold complete
- Mock users/posts/threads/notifications seeded
- Single-page tab-based prototype flow implemented

## Next Iterations (optional)
1. Introduce React Router for deep-linkable pages.
2. Persist state with `localStorage` and sync from a single store hook.
3. Split large `App.jsx` into feature components.
4. Add API adapter layer for future backend migration.
5. Add optimistic states, loading skeletons, and validation to improve UX fidelity.

## Demo Constraints
- No backend or real auth security.
- In-memory state resets on refresh.
- Notifications are synthetic and local.
