import React from 'react';
import { BarChart3, Target, TrendingUp, Zap } from 'lucide-react';

const stages = ['Novo lead', 'Qualificação', 'Proposta enviada', 'Negociação', 'Fechado'];
const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(Number(value) || 0);
function Metric({ label, value, note, Icon, color }) { return <article className="card metric-card live-metric"><div className="metric-top"><span>{label}</span><div className={`metric-icon ${color}`}><Icon size={17}/></div></div><strong className="metric-value">{value}</strong><div className="metric-foot"><span>{note}</span><span className="metric-live-dot"/></div></article>; }

export default function ReportsPage({ leads=[], summary, onExport, syncing, onSync }) {
  const open=leads.filter(lead=>!['Fechado','Perdido'].includes(lead.stage));
  const pipeline=open.reduce((sum,lead)=>sum+Number(lead.value||0),0);
  const closed=leads.filter(lead=>lead.stage==='Fechado').length;
  const conversion=leads.length?Math.round(closed/leads.length*100):0;
  const maxStage=Math.max(1,...stages.map(stage=>leads.filter(lead=>lead.stage===stage).length));
  return <div className="generic-page"><div className="generic-toolbar"><div><h2>Relatórios comerciais</h2><p>Indicadores calculados com dados do CRM e pedidos sincronizados do Bling.</p></div><div className="toolbar-actions"><button className="btn btn-secondary" disabled={syncing||!summary?.connected} onClick={onSync}>↻ Sincronizar Bling</button><button className="btn btn-secondary" onClick={onExport}>Exportar leads</button></div></div><div className="metrics-grid"><Metric label="Pipeline aberto" value={money(pipeline)} note={`${open.length} oportunidades abertas`} Icon={BarChart3} color="blue"/><Metric label="Vendas no mês" value={money(summary?.revenueMonth)} note={`${summary?.ordersMonth||0} pedidos no Bling`} Icon={TrendingUp} color="green"/><Metric label="Leads cadastrados" value={leads.length} note={`${summary?.counts?.customers||0} clientes sincronizados`} Icon={Target} color="violet"/><Metric label="Conversão CRM" value={`${conversion}%`} note={`${closed} oportunidades fechadas`} Icon={Zap} color="amber"/></div><div className="card report-table"><div className="card-head"><div><div className="card-title">Desempenho por etapa</div><div className="card-sub">Valores e volumes reais do pipeline</div></div></div>{stages.map(stage=>{const items=leads.filter(lead=>lead.stage===stage);const value=items.reduce((sum,lead)=>sum+Number(lead.value||0),0);return <div className="report-row" key={stage}><span>{stage}</span><div className="report-bar"><i style={{width:`${items.length/maxStage*100}%`}}/></div><strong>{items.length} leads</strong><b>{money(value)}</b></div>})}{!leads.length&&<div className="empty-state">Os relatórios serão preenchidos conforme leads e dados do Bling forem sincronizados.</div>}</div></div>;
}
