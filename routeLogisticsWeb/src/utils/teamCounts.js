export function teamCounts(members, ownerId) {
  const active = members.filter(member => member.status === 'active' && member.uid !== ownerId && member.role !== 'owner');
  return {
    staff: active.length,
    owners: ownerId ? 1 : members.filter(member => member.role === 'owner' && member.status === 'active').length,
    pending: members.filter(member => member.status === 'pending' && member.uid !== ownerId).length,
  };
}
