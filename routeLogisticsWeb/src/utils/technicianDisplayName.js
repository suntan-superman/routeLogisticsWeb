export function technicianDisplayName(member, fallback = 'Technician') {
  if (!member) return fallback;
  const fullName = [member.firstName, member.lastName].filter(Boolean).join(' ').trim();
  for (const value of [member.displayName, member.name, member.assignedToName, fullName, member.email]) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return fallback;
}
