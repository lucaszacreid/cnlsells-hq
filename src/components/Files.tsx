import { db } from '@/lib/db';
import { saveAttachment, deleteAttachment } from '@/lib/attachments';
import { Uploader, ConfirmDelete } from './client';

export async function Files({ entity, id }: { entity: string; id: number }) {
  const files = await db()<{ id: number; url: string; filename: string; size: number; uploaded_at: Date }[]>`
    select id, url, filename, size, uploaded_at from attachments where entity = ${entity} and entity_id = ${id} order by uploaded_at desc`;
  return (
    <div className="space-y-3">
      {files.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {files.map(f => (
            <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <a href={f.url} target="_blank" rel="noreferrer" className="min-w-0 truncate font-semibold underline decoration-taupe-l underline-offset-2">{f.filename}</a>
              <span className="flex shrink-0 items-center gap-3 text-[12px] text-taupe">{Math.max(1, Math.round(f.size / 1024))} KB
                <ConfirmDelete label="Remove" message={`Remove ${f.filename}?`} action={deleteAttachment.bind(null, f.id)} /></span>
            </li>
          ))}
        </ul>
      )}
      <Uploader entity={entity} entityId={id} save={saveAttachment} enabled={!!process.env.BLOB_READ_WRITE_TOKEN} />
    </div>
  );
}
