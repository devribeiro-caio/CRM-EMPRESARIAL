export function exportLeads(leads) {
  const columns = ['Contato','Empresa','E-mail','Telefone','Etapa','Valor','Responsável','Próximo follow-up'];
  const rows = leads.map(lead=>[lead.name,lead.company,lead.email,lead.phone,lead.stage,lead.value,lead.owner,lead.followup]);
  const csv='\uFEFF'+[columns,...rows].map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='formis-leads.csv';link.click();URL.revokeObjectURL(url);
}
