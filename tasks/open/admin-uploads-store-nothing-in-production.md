# Admin uploads store nothing in production

**Status:** ASSERTED · opened 2026-12-23 · read from the code, not tried on the live site

Staff cannot add a photo, a donation QR image or a report PDF on the live site. None of the three
storage providers in `src/lib/storage/index.ts` stores a file there:

- The default one writes to the server's own disk, which is read-only on Vercel, so the upload fails
  and staff see an error.
- The S3 and Cloudinary ones upload nothing. They build a web address and report success, so an animal
  would be saved with a photo that does not exist. Do not set `STORAGE_PROVIDER` to get past the error.

A photo can still be given by its web address. The options, the traps and what "done" means are in
`docs/tasks/TARGET_UPLOAD_STORAGE_STUBS.md`, which recommends Vercel's own file storage.

**Settles when:** the owner picks a storage service, a file uploaded on the live site can be opened at
the address the upload returned, and the providers that store nothing are removed.
