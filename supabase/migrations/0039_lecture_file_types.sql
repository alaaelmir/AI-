-- Lectures can be PDF, Word, PowerPoint, plain text or Markdown, with no page limit. The size
-- limit in force is set in the app and in process-document (25 MB unless configured); this is
-- the ceiling neither can pass.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-powerpoint',
      'text/plain',
      'text/markdown'
    ]
where id = 'lectures';
