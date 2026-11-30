import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const pages = pgTable('pages', {
  id: text('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  projectId: text('project_id'),
  title: text('title').notNull().default(''),
  content: text('content').notNull().default(''),
  pinned: boolean('pinned').notNull().default(false),
  versionsJson: text('versions_json').notNull().default('[]'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const chatSessions = pgTable('chat_sessions', {
  id: text('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  projectId: text('project_id'),
  title: text('title').notNull().default('Hội thoại Co-Pilot mới'),
  pinned: boolean('pinned').notNull().default(false),
  messagesJson: text('messages_json').notNull().default('[]'),
  draft: text('draft').notNull().default(''),
  model: text('model').notNull().default('gemini-4-hydrogen'),
  roleId: text('role_id'),
  webSearchEnabled: boolean('web_search_enabled').notNull().default(false),
  strictSourcesOnly: boolean('strict_sources_only').notNull().default(false),
  activeContextIdsJson: text('active_context_ids_json').notNull().default('[]'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const mediaAssets = pgTable('media_assets', {
  id: text('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  kind: text('kind').notNull(), // 'image' | 'video' | 'transcript'
  prompt: text('prompt').notNull().default(''),
  model: text('model').notNull(),
  aspectRatio: text('aspect_ratio'),
  mimeType: text('mime_type'),
  contentUrl: text('content_url').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  projects: many(projects),
  pages: many(pages),
  chatSessions: many(chatSessions),
  mediaAssets: many(mediaAssets),
}));

export const projectsRelations = relations(projects, ({ one }) => ({
  owner: one(users, {
    fields: [projects.userUid],
    references: [users.uid],
  }),
}));

export const pagesRelations = relations(pages, ({ one }) => ({
  owner: one(users, {
    fields: [pages.userUid],
    references: [users.uid],
  }),
}));

export const chatSessionsRelations = relations(chatSessions, ({ one }) => ({
  owner: one(users, {
    fields: [chatSessions.userUid],
    references: [users.uid],
  }),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ one }) => ({
  owner: one(users, {
    fields: [mediaAssets.userUid],
    references: [users.uid],
  }),
}));
