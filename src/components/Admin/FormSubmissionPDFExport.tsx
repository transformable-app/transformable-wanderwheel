'use client'

import { useDocumentInfo } from '@payloadcms/ui'

export default function FormSubmissionPDFExport() {
  const { id } = useDocumentInfo()
  if (!id) return null

  return <a href={`/api/form-submissions/export-pdf/${id}`}>Download PDF</a>
}
