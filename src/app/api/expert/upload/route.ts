
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import {
  supabaseAdmin,
  DOCUMENT_BUCKET,
} from '@/lib/supabaseAdmin'
import crypto from 'crypto'
import path from 'path'

export const runtime = 'nodejs'

const MAX_FILE_SIZE = 10 * 1024 * 1024

const ALLOWED_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
}

export async function POST(request: Request) {
  let uploadedPath: string | null = null

  try {
    const session = await getServerSession(authOptions)

    if (!session?.user || session.user.role !== 'EXPERT') {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const formData = await request.formData()
    const file = formData.get('file')
    const documentType = formData.get('documentType') || 'OTHER'

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: 'Please provide a valid file.' },
        { status: 400 }
      )
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File size cannot exceed 10 MB.' },
        { status: 400 }
      )
    }

    const extension = ALLOWED_TYPES[file.type]

    if (!extension) {
      return NextResponse.json(
        { error: 'Only PDF, PNG and JPEG files are allowed.' },
        { status: 400 }
      )
    }

    const profile = await prisma.expertProfile.findUnique({
      where: { userId: session.user.id },
    })

    if (!profile) {
      return NextResponse.json(
        { error: 'Expert profile not found.' },
        { status: 404 }
      )
    }

    const verification = await prisma.verification.findFirst({
      where: {
        expertId: profile.id,
        status: {
          in: [
            'DRAFT',
            'SUBMITTED',
            'UNDER_REVIEW',
            'NEEDS_MORE_INFORMATION',
          ],
        },
      },
    }) || await prisma.verification.create({
      data: {
        expertId: profile.id,
        status: 'DRAFT',
      },
    })

    const randomName = `${crypto.randomUUID()}${extension}`
    const storagePath = `${profile.id}/${randomName}`

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    const { error: uploadError } = await supabaseAdmin.storage
      .from(DOCUMENT_BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      console.error('Supabase upload error:', uploadError.message)

      return NextResponse.json(
        { error: 'Unable to upload document.' },
        { status: 500 }
      )
    }

    uploadedPath = storagePath

    const document = await prisma.$transaction(async (tx) => {
      const createdDocument =
        await tx.verificationDocument.create({
          data: {
            expertId: profile.id,
            verificationId: verification.id,
            documentType: String(documentType),
            fileName: path.basename(file.name),
            storagePath,
            mimeType: file.type,
            fileSize: file.size,
            status: 'PENDING',
          },
        })

      await tx.auditLog.create({
        data: {
          actorUserId: session.user.id,
          action: 'DOCUMENT_UPLOADED',
          entityType: 'VerificationDocument',
          entityId: createdDocument.id,
        },
      })

      return createdDocument
    })

    uploadedPath = null

    return NextResponse.json({
      success: true,
      id: document.id,
      fileName: document.fileName,
      status: document.status,
    })
  } catch (error) {
    console.error('Upload Error:', error)

    if (uploadedPath) {
      const { error: cleanupError } = await supabaseAdmin.storage
        .from(DOCUMENT_BUCKET)
        .remove([uploadedPath])

      if (cleanupError) {
        console.error(
          'Storage cleanup failed:',
          cleanupError.message
        )
      }
    }

    return NextResponse.json(
      { error: 'Document upload failed.' },
      { status: 500 }
    )
  }
}
