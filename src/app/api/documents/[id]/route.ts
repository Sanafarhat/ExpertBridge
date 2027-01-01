import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import {
  supabaseAdmin,
  DOCUMENT_BUCKET,
} from '@/lib/supabaseAdmin'

export const runtime = 'nodejs'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const { id } = await params

    const document =
      await prisma.verificationDocument.findUnique({
        where: { id },
        include: {
          expert: true,
        },
      })

    if (!document) {
      return NextResponse.json(
        { error: 'Document not found' },
        { status: 404 }
      )
    }

    const role = session.user.role

    if (role === 'INSTITUTION') {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      )
    }

    if (
      role === 'EXPERT' &&
      document.expert.userId !== session.user.id
    ) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      )
    }

    if (role !== 'EXPERT' && role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      )
    }

    const { data, error } = await supabaseAdmin.storage
      .from(DOCUMENT_BUCKET)
      .download(document.storagePath)

    if (error || !data) {
      console.error(
        'Document unavailable in Supabase Storage:',
        error?.message
      )

      return NextResponse.json(
        { error: 'Document file is unavailable.' },
        { status: 404 }
      )
    }

    const buffer = Buffer.from(await data.arrayBuffer())

    const safeFileName = document.fileName
      .replace(/[\r\n"]/g, '_')

    return new NextResponse(buffer, {
      headers: {
        'Content-Type':
          document.mimeType || 'application/octet-stream',
        'Content-Disposition':
          `inline; filename="${safeFileName}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('File Retrieval Error:', error)

    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    )
  }
}
