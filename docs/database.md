# Database Design

PostgreSQL + Prisma ORM schema located in [schema.prisma](file:///c:/CLG_Projects/prompt_war_lost_and_found/prisma/schema.prisma).

## Core Entities (22 Models)
- **Identity & Auth**: `User`, `Account`, `Session`, `VerificationToken`, `UserProfile`
- **Catalog & Items**: `ItemCategory`, `Item`, `ItemImage`, `ItemAttribute`, `ItemLocation`
- **Matching**: `Match` (unique on `[lostItemId, foundItemId]`), `MatchEvidence`
- **Verification**: `VerificationRequest`, `VerificationQuestion`, `VerificationAnswer`
- **Recovery & Chat**: `Recovery`, `Conversation`, `Message`
- **Operations**: `Notification` (unique `dedupeKey`), `AuditLog`, `Report`, `BackgroundJob`

## Key Design Decisions
- **Duplicate Match Prevention**: `@@unique([lostItemId, foundItemId])` on `Match` prevents duplicate candidate pairs.
- **Notification Deduplication**: Match notifications use unique dedupe keys, preventing repeated processing of the same item pair from creating duplicate notifications. Separate duplicate item reports have different IDs and are not semantically deduplicated.
- **Private Detail Isolation**: `Item.privateDetails` and `VerificationQuestion.expectedHintPrivate` are stored in the database and stripped from public API responses.
- **UTC Timestamps**: All `eventAt`, `handoverAt`, and audit timestamps are stored in UTC.
- **Indexes**: Composite indexes on `(itemType, status, visibility)`, `(categoryId, itemType, status)`, `(latitude, longitude)`, `(userId, isRead, createdAt)`, and `(status, confidenceScore)`.
