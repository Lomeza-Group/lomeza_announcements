# Phase 3 – connect announcements to Supabase

## 0. Run the SQL first
`supabase/migrations/20261211_announcement_people_and_locations.sql` (adds the
`get_announcement_people()` function and lets signed-in users read `locations`).

## 1. Copy these files (new or full replacements)
| File | Notes |
|---|---|
| `src/features/announcements/announcementsContext.ts` | replace (results can now be promises) |
| `src/features/announcements/approval.ts` | replace (adds `settle()`) |
| `src/features/announcements/ApprovalQueue.tsx` | replace (async approve/reject) |
| `src/features/announcements/AnnouncementManagement.tsx` | replace (async actions) |
| `src/features/announcements/announcementsApi.ts` | **new** |
| `src/features/announcements/SupabaseAnnouncementsProvider.tsx` | **new** |
| `src/features/locations/SupabaseLocationsProvider.tsx` | **new** |
| `src/features/notifications/NotificationBell.tsx` | **new** |
| `src/layouts/AppLayout.tsx` | replace (real mode uses the Supabase providers; demo mode is unchanged) |
| `src/features/announcements/approval.css` | append the new "Notification bell" block to what you already have |

If your agent has already edited any of these, ask it to merge rather than overwrite.

## 2. Edit `AnnouncementEditor.tsx`

Add `settle` to the approval import:

```ts
import { formatAuthorLine, settle } from './approval'
```

Add a state next to `isSaving`:

```ts
const [saveError, setSaveError] = useState<string | null>(null)
```

Make `submit` async and replace everything from `setErrors({})` to the end of the
function with:

```ts
setErrors({})
setPollErrors([])
setSaveError(null)
setIsSaving(true)

const draft: AnnouncementDraft = {
  ...form,
  coverImagePath,
  coverImageAlt: coverImageAlt.trim() || null,
  coverImageFile,
  coverImagePreviewUrl,
  poll: pollEnabled ? pollDraft : null,
}

let result
if (initial) {
  if (isReviewEdit && status === 'published') {
    // Admin saves their edits and approves in one step.
    result = await settle(
      updateAnnouncement(initial.id, draft, undefined, attachments),
    )
    if (result.success) {
      result = await settle(approveAnnouncement(initial.id))
    }
  } else {
    result = await settle(
      updateAnnouncement(initial.id, draft, status, attachments),
    )
  }
} else {
  result = await settle(
    createAnnouncement(draft, employee.full_name, status, attachments),
  )
}

setIsSaving(false)

if (!result.success) {
  setSaveError(result.error)
  return
}

savedRef.current = true
sessionUrlsRef.current.clear()
onSaved()
```

The signature becomes `const submit = async (status?: 'draft' | 'published' | 'pending_approval') => {`.

Show the error just above `<div className="editor-actions">`:

```tsx
{saveError && (
  <p className="field-error" role="alert">
    {saveError}
  </p>
)}
```

## 3. `src/utils/roles.ts`
Real admins have the role code `admin`. Make sure it appears in both lists:

```ts
// canAccessAdministration
return hasAnyRole(employee, ['admin', 'administrator', 'super_administrator'])
```

(`canManageAnnouncements` should already include `'admin'` from Phase 1.)

## 4. Known gaps in real mode (next phase)
Cover images, attachments and polls are **not saved yet**. The editor will refuse to
save a post that has any of them, with a clear message. Acknowledgements, comments
and reactions are also not connected. Employee Directory, Role Management and
Location Management still show demo data.
