// English is the default language.
// Short UI labels resolve directly from the English key passed to t('...').
// Structured keys below hold longer multi-line templates and defaults.
const en = {
  'cardStudio.sampleRequirement': `# Feature: Task Approval & Team Notification Flow
## Flow
- User submits a work request for approval --> Show "Pending Approval" status badge & banner
- Approver opens request detail --> Reviews attachments, adds optional comment, clicks "Approve" or "Request Changes"
- On approval --> Update status to "Approved", log audit entry, and send Push + In-App Notification to requester
## Edge Cases
- Approver can filter requests by status (Pending / Approved / Changes Requested)
- Once a request is already approved or archived, editing and deletion are disabled (show warning banner)`,
  'ai.welcomeMessage': `Hi! I'm **Meow AI** — your Sprint Assistant. Ask me anything about this sprint:
- Who is overloaded or still has available capacity?
- Summarize overdue tasks or items waiting in Code Review / QA Review
- Check blockers, unestimated cards, or unassigned tasks`,
  'ai.systemIdentity': 'Meow AI, an Agile Sprint Assistant for Azure DevOps dashboards',
};

export default en;
