import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import type { PhotoKind } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { workDate, workDateKey } from "@/lib/date";
import { delObject, extFor, photoKey, putObject } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;
const KINDS: PhotoKind[] = ["HARVEST", "QUALITY", "GROWTH", "MATERIAL", "OTHER"];

/**
 * Exactly what `crypto.randomUUID()` and the plain-HTTP `newUuid()` fallback
 * produce. A length check alone is not enough: this value becomes a storage path
 * segment, and `../<date>/<other-uuid>` is longer than 8 characters and resolves
 * to a real key inside the storage root — one worker overwriting another's photo.
 */
const CLIENT_UUID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Photo upload, kept off the /api/sync batch path on purpose: a 3 MB JPEG must
 * never delay a 2 KB harvest record, and it needs its own retry cadence on a
 * flaky field connection.
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // A malformed multipart body is a bad request, not a server error — and the
  // device must be told so, because 5xx and 4xx retry very differently.
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "invalid multipart body" }, { status: 400 });
  }

  const file = form.get("file");
  const clientUuid = String(form.get("clientUuid") ?? "");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  if (!CLIENT_UUID.test(clientUuid)) {
    return NextResponse.json({ error: "invalid clientUuid" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "file too large" }, { status: 413 });
  }

  const ext = extFor(file.type);
  if (!ext) {
    return NextResponse.json({ error: `unsupported type ${file.type}` }, { status: 415 });
  }

  // Idempotent, same as every other field-originated write.
  const existing = await db.photo.findUnique({
    where: { clientUuid },
    select: { id: true, storageKey: true },
  });
  if (existing) return NextResponse.json({ ok: true, ...existing });

  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.length > 0 ? v : null;
  };

  const takenAtRaw = str("takenAt");
  const takenAt = takenAtRaw ? new Date(takenAtRaw) : new Date();
  if (Number.isNaN(takenAt.getTime())) {
    return NextResponse.json({ error: "invalid takenAt" }, { status: 400 });
  }

  const kindRaw = str("kind");
  const kind: PhotoKind = KINDS.includes(kindRaw as PhotoKind) ? (kindRaw as PhotoKind) : "OTHER";

  // Sessions and quality issues are referenced by *client* uuid: the phone may
  // have created both while offline and never seen a server id.
  const sessionUuid = str("sessionClientUuid");
  const qualityUuid = str("qualityClientUuid");
  const [ws, qi] = await Promise.all([
    // Scoped to the uploader: a session reference is just a form field, and a
    // photo must not be able to attach itself to another worker's session.
    sessionUuid
      ? db.workSession.findFirst({
          where: { clientUuid: sessionUuid, workerId: session.sub },
          select: { id: true },
        })
      : null,
    qualityUuid
      ? db.qualityIssue.findUnique({ where: { clientUuid: qualityUuid }, select: { id: true } })
      : null,
  ]);

  const key = photoKey(workDateKey(takenAt), clientUuid, ext);
  await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);

  try {
    const photo = await db.photo.create({
      data: {
        clientUuid,
        kind,
        storageKey: key,
        bytes: file.size,
        takenAt,
        workDate: workDate(takenAt),
        caption: str("caption"),
        houseId: str("houseId"),
        lotId: str("lotId"),
        workSessionId: ws?.id ?? null,
        qualityIssueId: qi?.id ?? null,
        workerId: session.sub,
      },
      select: { id: true, storageKey: true },
    });
    return NextResponse.json({ ok: true, ...photo });
  } catch (err) {
    // Concurrent duplicate upload — the blob is already written, so just report
    // the row that won.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const winner = await db.photo.findUnique({
        where: { clientUuid },
        select: { id: true, storageKey: true },
      });
      if (winner) return NextResponse.json({ ok: true, ...winner });
    }
    // The row never landed, so nothing will ever reference this blob. The write
    // order stays blob-then-row on purpose — a row whose image is missing is a
    // broken record, while an orphan blob is merely litter — so clean up the
    // litter here rather than inverting the order.
    await delObject(key);
    throw err;
  }
}
