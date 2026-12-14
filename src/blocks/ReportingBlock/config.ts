import type { Block } from 'payload'

import { getDefaultReportingColumns, reportingColumnOptions } from './columns'

export const ReportingBlock: Block = {
  slug: 'reporting',
  interfaceName: 'ReportingBlock',
  labels: { singular: 'Reporting table', plural: 'Reporting tables' },
  fields: [
    { name: 'title', type: 'text', label: 'Table title' },
    { name: 'description', type: 'textarea', label: 'Description' },
    { name: 'roles', type: 'relationship', relationTo: 'roles', hasMany: true, label: 'Allowed roles', admin: { description: 'Leave empty to restrict this report to administrators.' } },
    {
      name: 'source', type: 'select', defaultValue: 'seoResults', label: 'Report data', required: true,
      admin: { components: { Field: '@/components/Admin/ReportingSourceField' } },
      options: [
        { label: 'Link-check results', value: 'linkChecks' },
        { label: 'SEO page results', value: 'seoResults' },
        { label: 'SEO opportunities', value: 'seoOpportunities' },
        { label: 'SEO issues', value: 'seoIssues' },
        { label: 'SEO quick evaluation', value: 'seoEvaluation' },
      ],
    },
    {
      name: 'linkCheck', type: 'relationship', relationTo: 'link-checks', label: 'Link check',
      admin: { condition: (_, siblingData) => siblingData?.source === 'linkChecks', description: 'The latest completed run from this check will be displayed by default.' },
    },
    {
      name: 'seoReport', type: 'relationship', relationTo: 'seo-reports', label: 'SEO report',
      admin: { condition: (_, siblingData) => ['seoResults', 'seoOpportunities', 'seoIssues', 'seoEvaluation'].includes(siblingData?.source), description: 'The latest completed run from this report will be displayed by default.' },
    },
    {
      name: 'runMode', type: 'select', defaultValue: 'latest', label: 'Run to display', required: true,
      options: [
        { label: 'Latest completed run', value: 'latest' },
        { label: 'Specific historical run', value: 'specific' },
      ],
    },
    {
      name: 'linkRun', type: 'relationship', relationTo: 'link-check-runs', label: 'Link-check run',
      admin: { condition: (_, siblingData) => siblingData?.source === 'linkChecks' && siblingData?.runMode === 'specific', description: 'Optional historical run override.' },
    },
    {
      name: 'seoRun', type: 'relationship', relationTo: 'seo-report-runs', label: 'SEO report run',
      admin: { condition: (_, siblingData) => ['seoResults', 'seoOpportunities', 'seoIssues', 'seoEvaluation'].includes(siblingData?.source) && siblingData?.runMode === 'specific', description: 'Optional historical run override.' },
    },
    {
      name: 'pageSize', type: 'select', defaultValue: '10', label: 'Rows per page', required: true,
      admin: { condition: (_, siblingData) => siblingData?.source !== 'seoEvaluation' },
      options: [5, 10, 25, 50].map((value) => ({ label: String(value), value: String(value) })),
    },
    {
      name: 'showHomepagePreview', type: 'checkbox', defaultValue: true, label: 'Show homepage preview',
      admin: { condition: (_, siblingData) => siblingData?.source === 'seoEvaluation', description: 'Display the screenshot captured for the selected SEO run above the summary.' },
    },
    {
      name: 'columns', type: 'array', label: 'Columns', minRows: 1, defaultValue: getDefaultReportingColumns('seoResults'),
      admin: { condition: (_, siblingData) => siblingData?.source !== 'seoEvaluation', description: 'Columns start with a useful default for the selected report data. Add, remove, reorder, or relabel them as needed.' },
      fields: [
        {
          name: 'field', type: 'select', options: reportingColumnOptions, required: true,
          admin: { components: { Field: '@/components/Admin/ReportingColumnField' } },
        },
        { name: 'label', type: 'text', label: 'Column label', required: true },
      ],
    },
  ],
}
