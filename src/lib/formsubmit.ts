/** Adds FormSubmit's _cc field so every address in `ccEmails` (comma-separated) gets a copy. */
export function appendFormCc(formData: FormData, ccEmails?: string | null, recipientEmail?: string) {
  const list = (ccEmails ?? '')
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e && e.toLowerCase() !== (recipientEmail ?? '').trim().toLowerCase());
  if (list.length) formData.append('_cc', list.join(','));
}
