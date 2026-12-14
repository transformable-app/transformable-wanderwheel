import type { FormSubmission } from '@/payload-types'

type SubmissionValue = { field?: unknown; value?: unknown }

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

const displayValue = (value: unknown): string => {
  if (value == null) return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export const getFormTitle = (form: unknown): string => {
  const record = asRecord(form)
  return typeof record.title === 'string' ? record.title : String(record.id || form || '')
}

export const getFieldLabels = (form: unknown): Map<string, string> => {
  const fields = asRecord(form).fields
  const labels = new Map<string, string>()
  if (!Array.isArray(fields)) return labels

  for (const field of fields) {
    const record = asRecord(field)
    if (typeof record.name === 'string') {
      labels.set(record.name, typeof record.label === 'string' ? record.label : record.name)
    }
  }

  return labels
}

export const getSubmissionValues = (submission: FormSubmission): Map<string, string> => {
  const values = new Map<string, string>()
  for (const item of (submission.submissionData || []) as SubmissionValue[]) {
    if (typeof item.field !== 'string' || item.field.toLowerCase().includes('recaptcha')) continue
    values.set(item.field, displayValue(item.value))
  }
  return values
}

const csvCell = (value: unknown): string => {
  const text = displayValue(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export const submissionsToCSV = (submissions: FormSubmission[]): string => {
  const fields = new Map<string, string>()
  for (const submission of submissions) {
    const labels = getFieldLabels(submission.form)
    for (const field of getSubmissionValues(submission).keys()) fields.set(field, labels.get(field) || field)
  }

  const headers = ['Submission ID', 'Form', 'Submitted At', ...fields.values()]
  const rows = submissions.map((submission) => {
    const values = getSubmissionValues(submission)
    return [
      submission.id,
      getFormTitle(submission.form),
      submission.createdAt,
      ...Array.from(fields.keys()).map((field) => values.get(field) || ''),
    ].map(csvCell)
  })

  return [headers.map(csvCell).join(','), ...rows.map((row) => row.join(','))].join('\r\n') + '\r\n'
}

const pdfText = (value: string): string =>
  value.replace(/[^\x20-\x7E]/g, '?').replace(/[\\()]/g, (char) => `\\${char}`)

export const submissionToPDF = (submission: FormSubmission): Buffer => {
  const lines = [
    'Form Submission',
    `Form: ${getFormTitle(submission.form)}`,
    `Submission ID: ${submission.id}`,
    `Submitted: ${submission.createdAt}`,
    '',
  ]
  const labels = getFieldLabels(submission.form)

  for (const [field, value] of getSubmissionValues(submission)) {
    const text = `${labels.get(field) || field}: ${value}`
    for (let i = 0; i < text.length; i += 92) lines.push(text.slice(i, i + 92))
    lines.push('')
  }

  const stream = [
    'BT',
    '/F1 11 Tf',
    '50 760 Td',
    ...lines.map((line, index) => `${index ? '0 -16 Td' : ''} (${pdfText(line)}) Tj`),
    'ET',
  ].join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]

  objects.forEach((object, index) => {
    offsets[index + 1] = Buffer.byteLength(pdf)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  })

  const xref = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n `)
    .join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`

  return Buffer.from(pdf)
}
