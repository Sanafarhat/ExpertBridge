'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  CheckCircle2,
  FileBadge,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react'

export interface VerificationDocumentItem {
  id: string
  documentType: string
  uploadedAt: string
}

const DOCUMENT_TYPES = [
  'PhD Certificate',
  'Professional Certification',
  'Institution Reference',
  'Other',
] as const

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
])

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default function VerificationDocumentsCard({
  initialDocuments,
}: {
  initialDocuments: VerificationDocumentItem[]
}) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [uploadedDocuments, setUploadedDocuments] = useState<
    VerificationDocumentItem[]
  >([])
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [documentType, setDocumentType] = useState<string>(DOCUMENT_TYPES[0])
  const [customDocumentType, setCustomDocumentType] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const documents = [
    ...initialDocuments,
    ...uploadedDocuments.filter(
      (uploaded) => !initialDocuments.some((doc) => doc.id === uploaded.id)
    ),
  ]

  const resetFileSelection = () => {
    setSelectedFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleToggleForm = () => {
    if (isUploading) return
    setErrorMessage(null)
    if (!isFormOpen) {
      setSuccessMessage(null)
    } else {
      resetFileSelection()
      setCustomDocumentType('')
    }
    setIsFormOpen((prev) => !prev)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null)
    setSuccessMessage(null)

    const file = e.target.files?.[0]
    if (!file) {
      setSelectedFile(null)
      return
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setErrorMessage('Only PDF, PNG and JPEG files are allowed.')
      resetFileSelection()
      return
    }

    if (file.size === 0) {
      setErrorMessage('Please select a valid non-empty file.')
      resetFileSelection()
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setErrorMessage('File size cannot exceed 10 MB.')
      resetFileSelection()
      return
    }

    setSelectedFile(file)
  }

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!selectedFile) {
      setErrorMessage('Please select a file to upload.')
      return
    }

    const resolvedDocumentType =
      documentType === 'Other' ? customDocumentType.trim() : documentType

    if (!resolvedDocumentType) {
      setErrorMessage('Please enter the name of the document type.')
      return
    }

    setErrorMessage(null)
    setSuccessMessage(null)
    setIsUploading(true)
    setUploadProgress(0)

    const formData = new FormData()
    formData.append('file', selectedFile)
    formData.append('documentType', resolvedDocumentType)

    try {
      const result = await new Promise<{
        id: string
        fileName: string
        status: string
      }>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', '/api/expert/upload')

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100)
            setUploadProgress(percent)
          }
        }

        xhr.onload = () => {
          let parsed: {
            error?: string
            id?: string
            fileName?: string
            status?: string
          } = {}
          try {
            parsed = JSON.parse(xhr.responseText || '{}')
          } catch {
            // Non-JSON response
          }

          if (xhr.status >= 200 && xhr.status < 300 && parsed.id) {
            setUploadProgress(100)
            resolve({
              id: parsed.id,
              fileName: parsed.fileName || selectedFile.name,
              status: parsed.status || 'PENDING',
            })
          } else {
            reject(new Error(parsed.error || 'Document upload failed.'))
          }
        }

        xhr.onerror = () => {
          reject(
            new Error('Network error while uploading document. Please try again.')
          )
        }

        xhr.send(formData)
      })

      setUploadedDocuments((prev) => {
        if (prev.some((doc) => doc.id === result.id)) return prev
        return [
          ...prev,
          {
            id: result.id,
            documentType: resolvedDocumentType,
            uploadedAt: new Date().toISOString(),
          },
        ]
      })

      setSuccessMessage(`"${result.fileName}" uploaded successfully.`)
      resetFileSelection()
      setCustomDocumentType('')
      setIsFormOpen(false)
      router.refresh()
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Document upload failed.'
      )
    } finally {
      setIsUploading(false)
      setUploadProgress(0)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <FileBadge className="w-5 h-5 text-accent" />
          Verification Documents
        </h3>
        <button
          type="button"
          onClick={handleToggleForm}
          disabled={isUploading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-accent hover:bg-accent-light text-white transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isFormOpen ? (
            <>
              <X className="w-4 h-4" />
              Cancel
            </>
          ) : (
            '+ Upload Document'
          )}
        </button>
      </div>

      {successMessage && (
        <div
          role="status"
          className="mb-6 flex items-center gap-2.5 p-3.5 rounded-xl border border-green-200 bg-green-50 text-green-800 text-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2.5 p-3.5 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {isFormOpen && (
        <form
          onSubmit={handleUpload}
          className="mb-6 p-5 rounded-xl border border-[#E7E6EF] bg-[#F8F6FF] space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="verification-document-type"
                className="block text-xs font-semibold text-secondary uppercase tracking-wider mb-1.5"
              >
                Document Type
              </label>
              <select
                id="verification-document-type"
                value={documentType}
                onChange={(e) => {
                  const nextType = e.target.value
                  setDocumentType(nextType)
                  setErrorMessage(null)
                  if (nextType !== 'Other') {
                    setCustomDocumentType('')
                  }
                }}
                disabled={isUploading}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent disabled:opacity-50"
              >
                {DOCUMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="verification-document-file"
                className="block text-xs font-semibold text-secondary uppercase tracking-wider mb-1.5"
              >
                Select File
              </label>
              <input
                ref={fileInputRef}
                id="verification-document-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={handleFileChange}
                disabled={isUploading}
                className="block w-full text-sm text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#F2EEFF] file:text-[#6046D8] hover:file:bg-[#E7DFFF] disabled:opacity-50 cursor-pointer"
              />
              <p className="text-xs text-slate-500 mt-1">
                PDF, PNG or JPEG up to 10 MB
              </p>
            </div>
          </div>

          {documentType === 'Other' && (
            <div>
              <label
                htmlFor="verification-custom-document-type"
                className="block text-xs font-semibold text-secondary uppercase tracking-wider mb-1.5"
              >
                Name of Document Type
              </label>
              <input
                id="verification-custom-document-type"
                type="text"
                value={customDocumentType}
                onChange={(e) => {
                  setErrorMessage(null)
                  setCustomDocumentType(e.target.value)
                }}
                disabled={isUploading}
                maxLength={100}
                placeholder="e.g. Award Certificate, Industry License"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent disabled:opacity-50"
              />
            </div>
          )}

          {selectedFile && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white border border-[#E7E6EF] rounded-lg text-sm">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-accent shrink-0" />
                <span className="font-medium text-slate-900 truncate">
                  {selectedFile.name}
                </span>
                <span className="text-xs text-slate-500 shrink-0">
                  ({formatFileSize(selectedFile.size)})
                </span>
              </div>
              {!isUploading && (
                <button
                  type="button"
                  onClick={resetFileSelection}
                  className="text-slate-400 hover:text-slate-600 transition-colors"
                  aria-label="Clear selected file"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {isUploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-[#171942]">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                  Uploading document...
                </span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 bg-[#F2EEFF] rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={handleToggleForm}
              disabled={isUploading}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                !selectedFile ||
                (documentType === 'Other' && !customDocumentType.trim()) ||
                isUploading
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-accent hover:bg-accent-light rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Upload Document
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {documents && documents.length > 0 ? (
        <div className="grid sm:grid-cols-2 gap-4">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex items-start gap-3 p-4 border border-slate-200 rounded-xl bg-slate-50"
            >
              <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-slate-900 capitalize">
                  {doc.documentType.replace('Proof', ' Proof')}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {new Date(doc.uploadedAt).toLocaleDateString()}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-slate-500 text-sm">
          No verification documents have been uploaded.
        </p>
      )}
    </div>
  )
}
