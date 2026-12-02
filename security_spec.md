# RON-SHO Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth:** `/users/{userId}` is the private root profile for an authenticated, email-verified user (`request.auth.uid == userId` and `request.auth.token.email_verified == true`).
- **PII Isolation:** User email and display name live strictly inside `/users/{userId}` with owner-only `get`, `create`, `update`, and `delete`. No `allow list` exists on `/users`.
- **Parent-Child Master Gate:** Every subcollection (`/projects/{projectId}`, `/pages/{pageId}`, `/sessions/{sessionId}`, `/media_assets/{assetId}`, `/automations/{automationId}`, `/team_bots/{botId}`, `/team_bot_rooms/{roomId}`, `/local_agent_tasks/{taskId}`) requires:
  1. Authenticated, email-verified owner (`request.auth.uid == userId`).
  2. Strict path ID validation (`isValidId`) on `get`, `create`, `update`, `delete` (never on `list`).
  3. Complete schema validation helper (`isValidProject`, `isValidPage`, `isValidSession`, `isValidMediaAsset`, `isValidAutomationItem`, `isValidTeamBot`, `isValidTeamBotRoom`, `isValidLocalAgentTask`) on BOTH `create` and `update`.
  4. Parent `/users/{userId}` existence check (`exists(...)`) on subcollection single-document `create` to prevent orphaned writes.
  5. Strict `ownerId == request.auth.uid` and `id == {docId}` integrity, immutable `id`/`ownerId`/`createdAt` on updates, and `syncedAt == request.time`.
  6. Secure list queries validating `resource.data.ownerId == request.auth.uid` without `get()`/`exists()` inside `allow list`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write:** Any read or write to `/users/u1/pages/p1` or `/users/u1/team_bot_rooms/r1` with `auth == null`.
2. **Unverified Email Spoof:** Authenticated write with `auth.token.email_verified == false`.
3. **Cross-Tenant PII Read:** User `u2` attempting `get` on `/users/u1`.
4. **Cross-Tenant Subcollection Read/List:** User `u2` attempting `get` or `list` on `/users/u1/pages`, `/users/u1/team_bots`, `/users/u1/team_bot_rooms`, or `/users/u1/local_agent_tasks`.
5. **Identity Spoofing on Create:** User `u1` creating `/users/u1/team_bots/b1` or `/users/u1/pages/p1` with `ownerId: "u2"`.
6. **Shadow Field Injection (Create):** User `u1` creating a project or team_bot with extra ghost field `isAdmin: true`.
7. **Shadow Field Injection (Update):** User `u1` updating a page or local_agent_task while injecting ghost field `role: "superadmin"`.
8. **Path ID Poisoning:** User `u1` writing a document with ID containing invalid chars or >128 chars (`"../../../etc/passwd"` or 200-char string).
9. **Value Poisoning (Oversized String / Invalid Enum):** User `u1` setting `page.title` > 300 chars, invalid `team_bot.handle` (missing `@` or uppercase), invalid `coordinationMode`, or invalid `sandboxMode`/`approvalPolicy`.
10. **Array Exhaustion Attack:** User `u1` writing `page.tags` > 12, `team_bot.memories` > 20, `team_bot_room.messages` > 80, or `local_agent_task.terminalLog` > 120.
11. **Immutable Field Tampering:** User `u1` updating `createdAt` or `ownerId` on an existing document.
12. **Client-Forged Timestamp:** User `u1` writing `syncedAt: 1700000000` instead of `request.time` (`serverTimestamp()`).
