import { supabase } from '../../lib/supabase'
import { ALL_LOCATIONS } from '../locations/locationTypes'
import { getFileExtension, isImageFile, isPdfFile } from './attachmentUtils'
import type {
  ActionResult,
  Announcement,
  AnnouncementAttachment,
  AnnouncementDraft,
  AnnouncementPoll,
  AnnouncementPriority,
  AnnouncementStatus,
  PollDraft,
  PollResponse,
  PollResultsVisibility,
  PollVoteResult,
} from './types'

const FILES_BUCKET = 'announcement-files'
const URL_TTL_SECONDS = 60 * 60
const URL_REFRESH_MARGIN_MS = 5 * 60 * 1000

interface TargetRow {
  location_id: string | null
}

interface AttachmentRow {
  id: string
  file_name: string
  file_path: string
  file_type: string
  file_size: number
  uploaded_by: string
  created_at: string
}

interface PollOptionRow {
  id: string
  option_text: string
  display_order: number
}

interface PollRow {
  id: string
  question: string
  allow_multiple_choices: boolean
  allow_vote_changes: boolean
  closes_at: string | null
  results_visibility: string
  created_at: string
  updated_at: string
  announcement_poll_options: PollOptionRow[] | null
}

interface PollResponseRow {
  poll_id: string
  announcement_id: string
  response_id: string
  is_mine: boolean
  option_ids: string[] | null
  submitted_at: string
}

interface AnnouncementRow {
  id: string
  author_id: string
  title: string
  content: string
  category: string
  priority: string
  status: string
  acknowledgement_enabled: boolean
  comments_enabled: boolean
  reactions_enabled: boolean
  published_at: string | null
  expires_at: string | null
  updated_at: string
  cover_image_path: string | null
  cover_image_alt: string | null
  submitted_at: string | null
  editing_by: string | null
  last_edited_by: string | null
  last_edited_at: string | null
  approved_by: string | null
  approved_at: string | null
  rejected_by: string | null
  rejection_reason: string | null
  announcement_targets: TargetRow[] | null
  announcement_attachments: AttachmentRow[] | null
  announcement_polls: PollRow | PollRow[] | null
}

interface PersonRow {
  id: string
  full_name: string
  company_email: string | null
}

const OK: ActionResult = { success: true, error: null }

function fail(error: string): ActionResult {
  return { success: false, error }
}

export const UNSUPPORTED_FEATURES_MESSAGE =
  'Choosing individual recipients is not saved to the database yet. Select whole locations instead.'

const CHANGED_ELSEWHERE_MESSAGE =
  'This announcement was changed by someone else, so that action is no longer available. The list has been refreshed.'

function describeError(error: {
  message?: string
  code?: string
}): string {
  // Messages raised by our database rules (code P0001) are written for people.
  if (error.code === 'P0001' && error.message) {
    return error.message
  }

  if (error.code === '42501') {
    return 'You do not have permission to do that.'
  }

  return 'Something went wrong while saving. Please try again.'
}

export function hasUnsupportedFeatures(draft: AnnouncementDraft): boolean {
  return (draft.excludedEmployeeIds?.length ?? 0) > 0
}

// ---------------------------------------------------------------------------
// Signed links for private files (cached so images do not reload on refresh)
// ---------------------------------------------------------------------------

interface CachedUrl {
  url: string
  expiresAt: number
}

const urlCache = new Map<string, CachedUrl>()

function readCache(key: string): string | null {
  const hit = urlCache.get(key)

  if (hit && hit.expiresAt - Date.now() > URL_REFRESH_MARGIN_MS) {
    return hit.url
  }

  return null
}

function writeCache(key: string, url: string) {
  urlCache.set(key, { url, expiresAt: Date.now() + URL_TTL_SECONDS * 1000 })
}

async function signInline(paths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  const missing: string[] = []

  for (const path of new Set(paths)) {
    const cached = readCache(`inline|${path}`)

    if (cached) {
      result.set(path, cached)
    } else {
      missing.push(path)
    }
  }

  if (missing.length > 0) {
    const { data, error } = await supabase.storage
      .from(FILES_BUCKET)
      .createSignedUrls(missing, URL_TTL_SECONDS)

    if (error) {
      console.error('[Lomeza announcements] signing files failed', error)
    } else {
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) {
          writeCache(`inline|${item.path}`, item.signedUrl)
          result.set(item.path, item.signedUrl)
        }
      }
    }
  }

  return result
}

async function signDownload(
  path: string,
  fileName: string,
): Promise<string | null> {
  const key = `download|${path}`
  const cached = readCache(key)

  if (cached) {
    return cached
  }

  const { data, error } = await supabase.storage
    .from(FILES_BUCKET)
    .createSignedUrl(path, URL_TTL_SECONDS, { download: fileName })

  if (error || !data?.signedUrl) {
    console.error('[Lomeza announcements] signing download failed', error)
    return null
  }

  writeCache(key, data.signedUrl)
  return data.signedUrl
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const SELECT_COLUMNS =
  'id, author_id, title, content, category, priority, status, acknowledgement_enabled, comments_enabled, reactions_enabled, published_at, expires_at, updated_at, cover_image_path, cover_image_alt, submitted_at, editing_by, last_edited_by, last_edited_at, approved_by, approved_at, rejected_by, rejection_reason, announcement_targets(location_id), announcement_attachments(id, file_name, file_path, file_type, file_size, uploaded_by, created_at), announcement_polls(id, question, allow_multiple_choices, allow_vote_changes, closes_at, results_visibility, created_at, updated_at, announcement_poll_options(id, option_text, display_order))'

function firstPoll(row: AnnouncementRow): PollRow | null {
  const value = row.announcement_polls

  if (!value) {
    return null
  }

  return Array.isArray(value) ? (value[0] ?? null) : value
}

function toPoll(
  pollRow: PollRow,
  responses: PollResponseRow[],
  currentEmployeeId: string,
): AnnouncementPoll {
  const mapped: PollResponse[] = responses.map((response) => ({
    id: response.response_id,
    pollId: response.poll_id,
    // Other people's votes are anonymous: the database never tells us who they are.
    employeeId: response.is_mine
      ? currentEmployeeId
      : `anonymous-${response.response_id}`,
    selectedOptionIds: response.option_ids ?? [],
    submittedAt: response.submitted_at,
  }))

  return {
    id: pollRow.id,
    question: pollRow.question,
    options: [...(pollRow.announcement_poll_options ?? [])]
      .sort((a, b) => a.display_order - b.display_order)
      .map((option) => ({
        id: option.id,
        label: option.option_text,
        order: option.display_order - 1,
      })),
    allowMultiple: pollRow.allow_multiple_choices,
    allowVoteChanges: pollRow.allow_vote_changes,
    closesAt: pollRow.closes_at,
    resultsVisibility: pollRow.results_visibility as PollResultsVisibility,
    responses: mapped,
    createdAt: pollRow.created_at,
    updatedAt: pollRow.updated_at,
  }
}

function toAnnouncement(
  row: AnnouncementRow,
  people: Map<string, PersonRow>,
  inlineUrls: Map<string, string>,
  downloadUrls: Map<string, string>,
  responsesByPoll: Map<string, PollResponseRow[]>,
  currentEmployeeId: string,
): Announcement {
  const person = (id: string | null) => (id ? people.get(id) : undefined)
  const author = person(row.author_id)
  const pollRow = firstPoll(row)

  return {
    id: row.id,
    title: row.title,
    content: row.content,
    category: row.category,
    priority: row.priority as AnnouncementPriority,
    status: row.status as AnnouncementStatus,
    acknowledgementEnabled: row.acknowledgement_enabled,
    commentsEnabled: row.comments_enabled,
    reactionsEnabled: row.reactions_enabled,
    publishedAt: row.published_at,
    expiresAt: row.expires_at,
    targetLocations: (row.announcement_targets ?? []).map(
      (target) => target.location_id ?? ALL_LOCATIONS,
    ),
    excludedEmployeeIds: [],
    author: author?.full_name ?? 'Unknown publisher',
    authorId: row.author_id,
    authorEmail: author?.company_email ?? null,
    read: true,
    updatedAt: row.updated_at,
    attachments: (row.announcement_attachments ?? []).map(
      (attachment): AnnouncementAttachment => ({
        id: attachment.id,
        announcementId: row.id,
        fileName: attachment.file_name,
        fileType: attachment.file_type,
        fileSize: attachment.file_size,
        uploadedBy: author?.full_name ?? '',
        createdAt: attachment.created_at,
        filePath: attachment.file_path,
        file: null,
        previewUrl: inlineUrls.get(attachment.file_path) ?? null,
        downloadUrl: downloadUrls.get(attachment.id) ?? null,
      }),
    ),
    coverImagePath: row.cover_image_path,
    coverImageAlt: row.cover_image_alt,
    coverImageFile: null,
    coverImagePreviewUrl: row.cover_image_path
      ? (inlineUrls.get(row.cover_image_path) ?? null)
      : null,
    poll: pollRow
      ? toPoll(pollRow, responsesByPoll.get(pollRow.id) ?? [], currentEmployeeId)
      : null,
    submittedAt: row.submitted_at,
    editingBy: person(row.editing_by)?.full_name ?? null,
    editingByEmail: person(row.editing_by)?.company_email ?? null,
    lastEditedBy: person(row.last_edited_by)?.full_name ?? null,
    lastEditedAt: row.last_edited_at,
    approvedBy: person(row.approved_by)?.full_name ?? null,
    approvedAt: row.approved_at,
    rejectedBy: person(row.rejected_by)?.full_name ?? null,
    rejectionReason: row.rejection_reason,
  }
}

export async function fetchAnnouncements(currentEmployeeId: string): Promise<{
  data: Announcement[]
  error: string | null
}> {
  const [rowsResult, peopleResult] = await Promise.all([
    supabase
      .from('announcements')
      .select(SELECT_COLUMNS)
      .order('updated_at', { ascending: false }),
    supabase.rpc('get_announcement_people'),
  ])

  if (rowsResult.error) {
    console.error('[Lomeza announcements] load failed', rowsResult.error)
    return {
      data: [],
      error: 'We could not load announcements. Please try again.',
    }
  }

  if (peopleResult.error) {
    // Names are a nicety: keep going and show "Unknown publisher".
    console.error('[Lomeza announcements] people lookup failed', peopleResult.error)
  }

  const people = new Map(
    ((peopleResult.data ?? []) as PersonRow[]).map((person) => [
      person.id,
      person,
    ]),
  )

  const rows = (rowsResult.data ?? []) as unknown as AnnouncementRow[]

  // Poll votes: your own, plus everyone's (anonymously) when you may see results.
  const announcementIdsWithPolls = rows
    .filter((row) => firstPoll(row))
    .map((row) => row.id)
  const responsesByPoll = new Map<string, PollResponseRow[]>()

  if (announcementIdsWithPolls.length > 0) {
    const { data, error } = await supabase.rpc('get_announcement_poll_responses', {
      p_announcement_ids: announcementIdsWithPolls,
    })

    if (error) {
      console.error('[Lomeza announcements] poll results failed', error)
    } else {
      for (const response of (data ?? []) as PollResponseRow[]) {
        const list = responsesByPoll.get(response.poll_id) ?? []
        list.push(response)
        responsesByPoll.set(response.poll_id, list)
      }
    }
  }

  // Private files: covers, and images/PDFs for preview.
  const inlinePaths: string[] = []
  const downloadTargets: { id: string; path: string; name: string }[] = []

  for (const row of rows) {
    if (row.cover_image_path) {
      inlinePaths.push(row.cover_image_path)
    }

    for (const attachment of row.announcement_attachments ?? []) {
      if (
        isImageFile(attachment.file_name, attachment.file_type) ||
        isPdfFile(attachment.file_name, attachment.file_type)
      ) {
        inlinePaths.push(attachment.file_path)
      }

      downloadTargets.push({
        id: attachment.id,
        path: attachment.file_path,
        name: attachment.file_name,
      })
    }
  }

  const inlineUrls = await signInline(inlinePaths)
  const downloadUrls = new Map<string, string>()

  await Promise.all(
    downloadTargets.map(async (target) => {
      const url = await signDownload(target.path, target.name)

      if (url) {
        downloadUrls.set(target.id, url)
      }
    }),
  )

  return {
    data: rows.map((row) =>
      toAnnouncement(
        row,
        people,
        inlineUrls,
        downloadUrls,
        responsesByPoll,
        currentEmployeeId,
      ),
    ),
    error: null,
  }
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

function toTargetIds(targetLocations: string[]): (string | null)[] {
  return targetLocations.map((id) => (id === ALL_LOCATIONS ? null : id))
}

/** Adds missing targets before removing stale ones so a failure never leaves a post with no audience. */
async function syncTargets(
  announcementId: string,
  targetLocations: string[],
): Promise<string | null> {
  const wanted = toTargetIds(targetLocations)

  const { data, error } = await supabase
    .from('announcement_targets')
    .select('id, location_id')
    .eq('announcement_id', announcementId)

  if (error) {
    return describeError(error)
  }

  const existing = (data ?? []) as { id: string; location_id: string | null }[]
  const existingIds = new Set(existing.map((row) => row.location_id))
  const wantedIds = new Set(wanted)

  const toAdd = wanted.filter((id) => !existingIds.has(id))
  const toRemove = existing
    .filter((row) => !wantedIds.has(row.location_id))
    .map((row) => row.id)

  if (toAdd.length > 0) {
    const { error: insertError } = await supabase
      .from('announcement_targets')
      .insert(
        toAdd.map((locationId) => ({
          announcement_id: announcementId,
          location_id: locationId,
        })),
      )

    if (insertError) {
      return describeError(insertError)
    }
  }

  if (toRemove.length > 0) {
    const { error: deleteError } = await supabase
      .from('announcement_targets')
      .delete()
      .in('id', toRemove)

    if (deleteError) {
      return describeError(deleteError)
    }
  }

  return null
}

function contentFields(draft: AnnouncementDraft) {
  return {
    title: draft.title.trim(),
    content: draft.content,
    category: draft.category,
    priority: draft.priority,
    acknowledgement_enabled: draft.acknowledgementEnabled,
    comments_enabled: draft.commentsEnabled,
    reactions_enabled: draft.reactionsEnabled,
  }
}

async function uploadFile(
  announcementId: string,
  folder: 'cover' | 'attachments',
  file: File,
): Promise<{ path: string | null; error: string | null }> {
  const extension = getFileExtension(file.name) || 'bin'
  const path = `${announcementId}/${folder}/${crypto.randomUUID()}.${extension}`

  const { error } = await supabase.storage
    .from(FILES_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false })

  if (error) {
    console.error('[Lomeza announcements] upload failed', error)
    return { path: null, error: `Could not upload "${file.name}". Please try again.` }
  }

  return { path, error: null }
}

async function removeObjects(paths: string[]) {
  if (paths.length === 0) {
    return
  }

  const { error } = await supabase.storage.from(FILES_BUCKET).remove(paths)

  if (error) {
    console.error('[Lomeza announcements] removing files failed', error)
  }
}

/** Uploads new attachments and records them. Every uploaded path is added to `tracker`. */
async function addAttachments(
  announcementId: string,
  employeeId: string,
  attachments: AnnouncementAttachment[],
  tracker: string[],
): Promise<string | null> {
  for (const attachment of attachments) {
    if (!attachment.file) {
      continue
    }

    const upload = await uploadFile(announcementId, 'attachments', attachment.file)

    if (!upload.path) {
      return upload.error
    }

    tracker.push(upload.path)

    const { error } = await supabase.from('announcement_attachments').insert({
      announcement_id: announcementId,
      file_name: attachment.fileName,
      file_path: upload.path,
      file_type: attachment.fileType,
      file_size: attachment.fileSize,
      uploaded_by: employeeId,
    })

    if (error) {
      console.error('[Lomeza announcements] attachment record failed', error)
      return describeError(error)
    }
  }

  return null
}

async function savePoll(
  announcementId: string,
  poll: PollDraft | null | undefined,
): Promise<string | null> {
  if (poll === undefined) {
    return null
  }

  const { error } = await supabase.rpc('save_announcement_poll', {
    p_announcement_id: announcementId,
    p_question: poll?.question.trim() ?? '',
    p_allow_multiple: poll?.allowMultiple ?? false,
    p_allow_vote_changes: poll?.allowVoteChanges ?? false,
    p_closes_at: poll?.closesAt ?? null,
    p_results_visibility: poll?.resultsVisibility ?? 'after_vote',
    p_options: poll ? poll.options.map((option) => option.label.trim()) : [],
  })

  if (error) {
    console.error('[Lomeza announcements] saving poll failed', error)
    return describeError(error)
  }

  return null
}

export async function setStatus(
  id: string,
  to: AnnouncementStatus,
  allowedFrom: AnnouncementStatus[],
  extra: Record<string, unknown> = {},
): Promise<ActionResult> {
  const { data, error } = await supabase
    .from('announcements')
    .update({ status: to, ...extra })
    .eq('id', id)
    .in('status', allowedFrom)
    .select('id')

  if (error) {
    return fail(describeError(error))
  }

  if (!data || data.length === 0) {
    return fail(CHANGED_ELSEWHERE_MESSAGE)
  }

  return OK
}

export async function createAnnouncementRow(
  employeeId: string,
  draft: AnnouncementDraft,
  attachments: AnnouncementAttachment[],
  status: AnnouncementStatus,
): Promise<ActionResult> {
  const { data, error } = await supabase
    .from('announcements')
    .insert({
      ...contentFields(draft),
      author_id: employeeId,
      status: 'draft',
      cover_image_alt: draft.coverImageAlt ?? null,
    })
    .select('id')
    .single()

  if (error || !data) {
    return fail(error ? describeError(error) : 'Could not create the announcement.')
  }

  const id = (data as { id: string }).id
  const uploaded: string[] = []

  // If anything below fails the whole announcement is removed again, files included.
  const undo = async (message: string): Promise<ActionResult> => {
    await removeObjects(uploaded)
    await supabase.from('announcements').delete().eq('id', id)
    return fail(message)
  }

  if (draft.targetLocations.length > 0) {
    const targetError = await syncTargets(id, draft.targetLocations)

    if (targetError) {
      return undo(targetError)
    }
  }

  let coverPath: string | null = null

  if (draft.coverImageFile) {
    const upload = await uploadFile(id, 'cover', draft.coverImageFile)

    if (!upload.path) {
      return undo(upload.error ?? 'Could not upload the cover image.')
    }

    uploaded.push(upload.path)
    coverPath = upload.path
  }

  const attachmentError = await addAttachments(id, employeeId, attachments, uploaded)

  if (attachmentError) {
    return undo(attachmentError)
  }

  const pollError = await savePoll(id, draft.poll ?? null)

  if (pollError) {
    return undo(pollError)
  }

  if (coverPath) {
    const { error: coverError } = await supabase
      .from('announcements')
      .update({ cover_image_path: coverPath })
      .eq('id', id)

    if (coverError) {
      return undo(describeError(coverError))
    }
  }

  // The status change is last: once a post is pending, the publisher can no longer change its files.
  if (status !== 'draft') {
    const result = await setStatus(id, status, ['draft'])

    if (!result.success) {
      return fail(`Saved as a draft, but it could not be moved on: ${result.error}`)
    }
  }

  return OK
}

export interface CurrentFiles {
  status: AnnouncementStatus
  coverImagePath: string | null
  attachments: AnnouncementAttachment[]
}

export async function updateAnnouncementRow(
  id: string,
  employeeId: string,
  draft: AnnouncementDraft,
  attachments: AnnouncementAttachment[] | undefined,
  status: AnnouncementStatus | undefined,
  current: CurrentFiles,
): Promise<ActionResult> {
  const uploaded: string[] = []

  const undoNewFiles = async () => {
    if (uploaded.length === 0) {
      return
    }

    await supabase
      .from('announcement_attachments')
      .delete()
      .in('file_path', uploaded)
    await removeObjects(uploaded)
  }

  // 1. New files first, so a failed upload changes nothing else.
  let coverPath: string | null = draft.coverImagePath ?? null

  if (draft.coverImageFile) {
    const upload = await uploadFile(id, 'cover', draft.coverImageFile)

    if (!upload.path) {
      return fail(upload.error ?? 'Could not upload the cover image.')
    }

    uploaded.push(upload.path)
    coverPath = upload.path
  }

  const keptIds = new Set((attachments ?? []).map((attachment) => attachment.id))
  const removedAttachments =
    attachments === undefined
      ? []
      : current.attachments.filter((attachment) => !keptIds.has(attachment.id))

  const attachmentError = await addAttachments(
    id,
    employeeId,
    (attachments ?? []).filter((attachment) => Boolean(attachment.file)),
    uploaded,
  )

  if (attachmentError) {
    await undoNewFiles()
    return fail(attachmentError)
  }

  // 2. Audience and poll.
  const targetError = await syncTargets(id, draft.targetLocations)

  if (targetError) {
    await undoNewFiles()
    return fail(targetError)
  }

  const pollError = await savePoll(id, draft.poll)

  if (pollError) {
    await undoNewFiles()
    return fail(pollError)
  }

  // 3. The post itself (status is handled last, below).
  const { data, error } = await supabase
    .from('announcements')
    .update({
      ...contentFields(draft),
      cover_image_alt: draft.coverImageAlt ?? null,
      cover_image_path: coverPath,
    })
    .eq('id', id)
    .select('id')

  if (error) {
    await undoNewFiles()
    return fail(describeError(error))
  }

  if (!data || data.length === 0) {
    await undoNewFiles()
    return fail('You do not have permission to change this announcement.')
  }

  // 4. Clean up what was removed or replaced.
  if (removedAttachments.length > 0) {
    await supabase
      .from('announcement_attachments')
      .delete()
      .in(
        'id',
        removedAttachments.map((attachment) => attachment.id),
      )
    await removeObjects(
      removedAttachments
        .map((attachment) => attachment.filePath)
        .filter((path): path is string => Boolean(path)),
    )
  }

  if (current.coverImagePath && current.coverImagePath !== coverPath) {
    await removeObjects([current.coverImagePath])
  }

  // 5. Status change last: once a post is pending, the publisher can no longer change its files.
  if (status && status !== current.status) {
    return setStatus(id, status, [current.status])
  }

  return OK
}

export async function castPollVoteRow(
  announcementId: string,
  optionIds: string[],
): Promise<PollVoteResult> {
  const { error } = await supabase.rpc('cast_poll_vote', {
    p_announcement_id: announcementId,
    p_option_ids: optionIds,
  })

  if (error) {
    return { success: false, error: describeError(error) }
  }

  return { success: true, error: null }
}
