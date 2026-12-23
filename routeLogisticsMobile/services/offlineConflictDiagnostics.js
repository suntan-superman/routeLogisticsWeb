// Metadata only. Never include work notes, report answers, or photo contents.
function conflictOperationSummary(row) {
  if (!row || row.kind !== 'job') return null;
  const patch = row.patch && typeof row.patch === 'object' ? row.patch : {};
  const fields = Object.keys(patch).sort();
  const server = row.server && typeof row.server === 'object' ? row.server : null;
  const serverMatches = server ? Object.fromEntries(fields.map(field => {
    const serverField = field === 'notes' ? 'notes' : field;
    return [field, Object.hasOwn(server, serverField) ? JSON.stringify(patch[field]) === JSON.stringify(server[serverField]) : null];
  })) : null;
  return {
    id: row.id, kind: row.kind, state: row.state, errorCode: row.errorCode || null,
    patchFields: fields, intendedStatus: typeof patch.status === 'string' ? patch.status : null,
    expectedVersion: row.expectedVersion || null, baseVersion: row.baseVersion || null,
    serverVersion: row.serverVersion || null, submittedAt: row.submittedAt || null,
    attempts: row.attempts || 0, serverMatches,
  };
}
module.exports = { conflictOperationSummary };
