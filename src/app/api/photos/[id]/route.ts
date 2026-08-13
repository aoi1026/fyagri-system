import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { getObject } from "@/lib/storage";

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

  return new NextResponse(new Uint8Array(obj.data), {
    headers: {
      "content-type": obj.contentType,
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}
