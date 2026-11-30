// Only compare complete pairs. Preserve all raw records in the report.
function pairedRows(records,size,label) {
  const rows = records.filter(r=>r.size===size && Number.isInteger(r.rep) && r.label===label);
  const peer=label==='baseline'?'candidate':'baseline';
  return rows.filter(r=>!r.failure && records.some(p=>p.size===size && p.rep===r.rep && p.label===peer && !p.failure));
}
module.exports={pairedRows};
