// A recorded appointment is a retained job, including cancelled history.
// A service date is authoritative only after the job is completed.
function summarizeCustomerActivity(jobs) {
  const appointments = jobs.filter(job => !job.deletedAt);
  const completed = appointments.filter(job => job.status === 'completed' && /^\d{4}-\d{2}-\d{2}$/.test(job.date || ''));
  return {
    appointmentCount: appointments.length,
    lastServiceDate: completed.reduce((latest, job) => job.date > latest ? job.date : latest, ''),
  };
}
module.exports = { summarizeCustomerActivity };
