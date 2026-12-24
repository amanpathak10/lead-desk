// Who can see which leads.
//   admin   - every lead
//   manager - every lead in their team
//   member  - leads in their team that are assigned to them or unassigned
// Any unrecognised role falls through to the member scope below, so an
// unexpected role value gets the least access rather than the most.
export function leadScope(user) {
  if (user.role === 'admin') return { where: '1 = 1', params: [] };
  if (user.role === 'manager') return { where: 'leads.team = ?', params: [user.team] };
  return {
    where: 'leads.team = ? AND (leads.owner_id = ? OR leads.owner_id IS NULL)',
    params: [user.team, user.id],
  };
}
