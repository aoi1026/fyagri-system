import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { getObject, safeContentType } from "@/lib/storage";

export const runtime = "nodejs";

/** Serve a stored photo by row id. Auth-gated — field photos are farm records. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new NextResponse("unauthorized", { status: 401 });

  const { id } = await params;
  const photo = await db.photo.findUnique({ where: { id }, select: { storageKey: true } });
  if (!photo) return new NextResponse("not found", { status: 404 });

  const obj = await getObject(photo.storageKey);
  if (!obj) return new NextResponse("not found", { status: 404 });

  // The stored content type originated from the uploading handset, so it is
  // whitelisted before being echoed back, and sniffing is disabled: a field
  // photo must never be interpreted as anything but an image.
  return new NextResponse(new Uint8Array(obj.data), {
    headers: {
      "content-type": safeContentType(obj.contentType),
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
