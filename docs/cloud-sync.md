# Optional Supabase account and cloud library

Cloud sync is opt-in. The local demo, local scene library, JSON export, and silent/narrated video export continue to work without an account.

## One-time Supabase setup

1. Create a Supabase project and enable the **Email** Auth provider. Email-confirmation and password rules are project settings.
2. Open the Supabase SQL Editor and run [`supabase/schema.sql`](../supabase/schema.sql). The script is rerunnable; review it before running it in a shared project.
3. In CreVid’s server `.env`, set:

   ```dotenv
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_PUBLISHABLE_KEY=your-publishable-or-anon-key
   ```

   `SUPABASE_ANON_KEY` is accepted as an alternative to `SUPABASE_PUBLISHABLE_KEY`. Use the project **origin only**, without a path, query, fragment, or embedded credentials. Restart CreVid after editing `.env`.
4. Open **Account & cloud library**, create an account or sign in, then choose **Sync now**. If confirmation is required, confirm the email through Supabase’s flow and then sign in. CreVid does not claim a particular project’s confirmation behavior.

The URL and publishable/anon key are environment-only public configuration; there is no browser form for pasting Supabase secrets. The server rejects `sb_secret_` keys and JWTs whose role is `service_role`. **Never use a service-role key in CreVid or a browser.** The production CSP permits a connection only to the validated Supabase origin in addition to `'self'`.

## What is synchronized

- Up to **eight validated scene projects**, including scene JSON, prompt, chat messages, mode, and update timestamp.
- Up to **200 deletion tombstones**, so a deletion on one browser does not immediately resurrect on another.
- Quality reports are recomputed from the validated scene instead of trusting a stored score.

CreVid does **not** upload rendered videos, scene-provider keys, narration-provider keys, Supabase passwords, or service-role credentials. Project parsing creates a fresh validated object and strips unexpected message fields. Supabase Auth session tokens are persisted by `supabase-js` in browser localStorage under an origin-specific CreVid key; sign out removes the session but retains local projects.

## Schema and RLS

The schema creates:

- `public.crevid_projects` with primary key `(user_id, id)` and a JSONB object payload.
- `public.crevid_project_tombstones` with primary key `(user_id, id)` and `deleted_at`.

It enables RLS on both tables, revokes broad `PUBLIC`/`anon`/`authenticated` table privileges, grants only authenticated SELECT/INSERT/UPDATE/DELETE, and adds per-action policies requiring `(select auth.uid()) = user_id`. Browser queries also filter by the verified session user ID and reject a returned row with a different owner.

**Running the SQL is not a substitute for testing your project.** Use two test users and verify that each can perform only its own CRUD operations and that `anon` has no access. Supabase’s `service_role` bypasses RLS and must remain server-only. The repository’s mocked adapter tests verify owner filters and write behavior, but no live Supabase project or RLS policy has been tested during this milestone.

## Conflict and failure semantics

Sync is **manual**, not background/real-time synchronization.

- The newest project `updatedAt` wins. Exact project timestamp ties use deterministic content ordering so two browsers choose the same winner.
- The newest deletion tombstone wins over an older project. Deletion wins an exact project/delete timestamp tie.
- A newer edit can supersede an older tombstone. Invalid remote data or a merge beyond eight projects/200 tombstones stops before the first write.
- Legacy local records without a valid timestamp may use the existing local migration fallback; newly validated/cloud records with invalid timestamps are rejected.
- Local deletion writes a tombstone. Signing out does not delete local work. If a completed sync removes the currently open project, CreVid resets the workspace and says so.

The adapter uses several independent Supabase requests; **cloud writes are not atomic**. Winning tombstones/projects are uploaded before losing rows are deleted to reduce resurrection after an interrupted sync, but this is not a transaction. A failure after one request can leave the cloud partially updated, and simultaneous edits can overwrite one another. After any error, verify both libraries and rerun **Sync now**. Local persistent state is replaced only after the adapter finishes, but browser-storage quota/privacy failures are reported explicitly and can make a reload restore older data. Avoid simultaneous editing and keep independent JSON backups for important work.

## Verification limit

Production Chromium validation mocked Supabase Auth and REST at the browser boundary while using the real built account dialog, Supabase client, sync planner, and local persistence. It covered sign-in, upload, sign-out/local retention, fresh-browser download, deletion/tombstone upload, outage retention, and project-dependent sign-up messaging. **No real Supabase Auth request, database migration, or RLS allow/deny test has succeeded during this milestone.**
