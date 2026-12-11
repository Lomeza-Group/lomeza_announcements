# Phase 4 – cover images, attachments and polls saved in the database

## 1. Run the SQL
`supabase/migrations/20261212_files_and_polls.sql` in the Supabase SQL Editor.

## 2. Replace these two files
- `src/features/announcements/announcementsApi.ts`
- `src/features/announcements/SupabaseAnnouncementsProvider.tsx`

## 3. Five small edits

### a) `types.ts` – add one line to `AnnouncementAttachment`
```ts
  previewUrl?: string | null
  downloadUrl?: string | null
```

### b) `announcementsContext.ts` – make voting able to wait for the database
Change the `castPollVote` entry to:
```ts
  castPollVote: (
    announcementId: string,
    selectedOptionIds: string[],
  ) => MaybePromise<PollVoteResult>
```

### c) `PollBlock.tsx` – make `handleVote` async
Change the first two lines of `handleVote` to:
```ts
  const handleVote = async () => {
    const result = await castPollVote(announcement.id, selected)
```
(the rest of the function stays the same).

### d) `attachmentUtils.ts` – replace `downloadAttachmentFile`
```ts
export function downloadAttachmentFile(
  attachment: AnnouncementAttachment,
): void {
  const fileUrl = attachment.file ? URL.createObjectURL(attachment.file) : null
  const url = attachment.downloadUrl ?? fileUrl ?? attachment.previewUrl ?? null

  if (!url) {
    return
  }

  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = attachment.fileName
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()

  if (fileUrl) {
    window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000)
  }
}
```

### e) `AttachmentPreview.tsx` – allow download for saved files
Find:
```ts
            const canDownload = Boolean(
              attachment.file || attachment.previewUrl,
            )
```
Replace with:
```ts
            const canDownload = Boolean(
              attachment.file || attachment.previewUrl || attachment.downloadUrl,
            )
```

## 4. Test (real mode, not demo)
1. As the publisher: create a post with a cover image, an attachment and a poll, audience "All locations", **Send for approval**.
2. As the admin: the post appears in the queue. Open **View**: the cover, attachment and poll show. Approve.
3. As any employee in that audience: open the post, vote in the poll, download the attachment.
4. As the admin: reopen the poll results; votes are counted but not attributed.
