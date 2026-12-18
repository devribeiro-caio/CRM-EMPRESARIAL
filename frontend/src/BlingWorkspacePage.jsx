import React, { useEffect, useMemo, useState } from 'react';
import { Download, Filter, Printer, RefreshCw, Search, X } from 'lucide-react';
import { apiUrl } from './api.js';

const modules = {
  'Clientes Bling': { key: 'clientes', columns: [['name', 'Cliente'], ['company', 'Empresa'], ['email', 'E-mail'], ['phone', 'Telefone'], ['status', 'Status']], statuses: ['Todos', 'Quente', 'Morno', 'Frio'] },
  Pedidos: { key: 'pedidos', columns: [['number', 'Pedido'], ['date', 'Data'], ['contactName', 'Cliente'], ['sellerName', 'Vendedor'], ['total', 'Valor'], ['status', 'Situação']], statuses: ['Todos', 'Em aberto', 'Atendido', 'Cancelado'] },
  Produtos: { key: 'produtos', columns: [['code', 'Código'], ['name', 'Produto'], ['price', 'Preço'], ['status', 'Situação']], statuses: ['Todos', 'Ativo', 'Inativo'] },
  Estoque: { key: 'estoque', columns: [['code', 'Código'], ['name', 'Produto'], ['physical', 'Estoque físico'], ['available', 'Disponível'], ['status', 'Situação']], statuses: ['Todos', 'Disponível', 'Sem saldo'] },
  Compras: { key: 'compras', columns: [['number', 'Compra'], ['date', 'Data'], ['supplierName', 'Fornecedor'], ['total', 'Valor'], ['status', 'Situação']], statuses: ['Todos', 'Aberto', 'Recebido', 'Cancelado'] },
  Financeiro: { key: 'financeiro', columns: [['contactName', 'Contato'], ['issueDate', 'Emissão'], ['dueDate', 'Vencimento'], ['amount', 'Valor original'], ['balance', 'Em aberto'], ['status', 'Situação']], statuses: ['Todos', 'Em aberto', 'Pago', 'Recebido', 'Cancelado'] }
};
const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = value => value ? new Date(value).toLocaleDateString('pt-BR') : '—';
const printable = value => {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value !== 'object') return String(value) === '[object Object]' ? 'Indefinido' : value;
  return printable(value.valor ?? value.descricao ?? value.nome ?? value.situacao ?? value.label ?? value.id);
};
const display = (key, value) => key === 'total' || key === 'amount' || key === 'balance' || key === 'price' ? money(value) : key === 'date' || key === 'issueDate' || key === 'dueDate' ? date(value) : printable(value);

async function downloadCsv(rows, columns, filename) {
  const quote = value => `"${String(printable(value) === '—' ? '' : printable(value)).replaceAll('"', '""')}"`;
  const lines = [columns.map(([, title]) => quote(title)).join(';'), ...rows.map(row => columns.map(([key]) => quote(row[key])).join(';'))];
  const blob = new Blob(['\ufeff', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const href = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = href; link.download = filename; link.click(); URL.revokeObjectURL(href);
}

export default function BlingWorkspacePage({ active, token, canManageBling, syncing, onSync }) {
  const config = modules[active];
  const [search, setSearch] = useState(''); const [query, setQuery] = useState(''); const [status, setStatus] = useState('Todos');
  const [page, setPage] = useState(1); const [result, setResult] = useState({ data: [], total: 0, lastSyncedAt: null });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false); const [sellerFilter, setSellerFilter] = useState(''); const [dateFrom, setDateFrom] = useState(''); const [dateTo, setDateTo] = useState(''); const [selected, setSelected] = useState([]);
  const financialKind = status === 'A pagar' ? 'pagar' : 'receber';
  const moduleKey = active === 'Financeiro' ? financialKind : config.key;
  useEffect(() => { const timeout = window.setTimeout(() => setQuery(search.trim()), 300); return () => window.clearTimeout(timeout); }, [search]);
  useEffect(() => setPage(1), [query, status, active]);
  useEffect(() => {
    let mounted = true; const controller = new AbortController();
    setBusy(true); setError('');
    const params = new URLSearchParams({ page: String(page), limit: '25' });
    if (query) params.set('q', query);
    if (active === 'Pedidos') { if (sellerFilter) params.set('seller', sellerFilter); if (dateFrom) params.set('dateFrom', dateFrom); if (dateTo) params.set('dateTo', dateTo); }
    if (status !== 'Todos' && !(active === 'Financeiro' && ['A receber', 'A pagar'].includes(status))) params.set('status', status);
    fetch(apiUrl(`/erp/${moduleKey}?${params}`), { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.message || 'Não foi possível carregar esta área.'); return data; })
      .then(data => { if (mounted) setResult(data); })
      .catch(problem => { if (mounted && problem.name !== 'AbortError') setError(problem.message); })
      .finally(() => { if (mounted) setBusy(false); });
    return () => { mounted = false; controller.abort(); };
  }, [token, moduleKey, page, query, status, active, sellerFilter, dateFrom, dateTo]);
  useEffect(() => setSelected([]), [active, page, query, status, sellerFilter, dateFrom, dateTo]);
  const columns = useMemo(() => config.columns, [config]);
  const maxPage = Math.max(1, Math.ceil((result.total || 0) / (result.limit || 25)));
  const selectedRows = result.data.filter(row => selected.includes(String(row.id)));
  const selectedTotal = selectedRows.reduce((sum, row) => sum + (Number(row.total) || 0), 0);
  const printSelected = () => {
    if (!selectedRows.length) return;
    const escape = value => String(printable(value)).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    const rows = selectedRows.map(row => `<tr><td>${escape(row.number)}</td><td>${escape(date(row.date))}</td><td>${escape(row.contactName)}</td><td>${escape(row.sellerName)}</td><td>${escape(money(row.total))}</td><td>${escape(row.status)}</td></tr>`).join('');
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(`<html><head><title>Pedidos de venda · Formis</title><style>body{font:12px Arial;padding:24px;color:#222}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{padding:8px;border:1px solid #ccc;text-align:left}th{background:#eee}</style></head><body><h1>Pedidos de venda · Formis</h1><p>${selectedRows.length} pedido(s) · Total ${escape(money(selectedTotal))}</p><table><thead><tr><th>Número</th><th>Data</th><th>Cliente</th><th>Vendedor</th><th>Total</th><th>Situação</th></tr></thead><tbody>${rows}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
    printWindow.document.close();
  };
  const description = active === 'Clientes Bling'
    ? 'Contatos importados da conta Bling, consultados no CRM.'
    : active === 'Pedidos'
      ? 'Pedidos de venda sincronizados. Vendedores veem somente os próprios pedidos vinculados.'
      : active === 'Produtos' || active === 'Estoque'
        ? 'Posição de estoque disponível a partir dos produtos sincronizados no Bling.'
        : active === 'Compras'
          ? 'Pedidos de compra e fornecedores consultados da conta Bling.'
          : 'Consulte contas a receber e a pagar sincronizadas da conta Bling.';
  return <div className="generic-page">
    <div className="generic-toolbar"><div><h2>{active}</h2><p>{description}</p></div><div className="toolbar-actions">{active==='Pedidos'&&<><button className="btn btn-secondary" onClick={()=>setFiltersOpen(open=>!open)}><Filter size={15}/>{filtersOpen?'Ocultar filtros':'Filtrar'}</button><button className="btn btn-secondary" disabled={!selectedRows.length} onClick={printSelected}><Printer size={15}/> Imprimir selecionados ({selectedRows.length})</button></>}{canManageBling&&<button className="btn btn-secondary" disabled={syncing} onClick={onSync}><RefreshCw size={15} className={syncing?'spin':''}/>{syncing?'Sincronizando…':'Atualizar do Bling'}</button>}<button className="btn btn-secondary" disabled={!result.data.length} onClick={()=>downloadCsv(selectedRows.length?selectedRows:result.data,columns,`${config.key}-formis.csv`)}><Download size={15}/>{selectedRows.length?'Exportar selecionados':'Exportar página CSV'}</button></div></div>
    <div className="card leads-card">
      <div className="lead-filters"><label className="lead-search"><Search size={15}/><input value={search} placeholder={active==='Pedidos'?'Pesquisar nome, e-mail, CPF/CNPJ ou nº do pedido':'Buscar nos dados sincronizados'} onChange={event=>setSearch(event.target.value)}/></label><label className="lead-stage-filter"><select aria-label="Filtrar situação" value={status} onChange={event=>setStatus(event.target.value)}>{config.statuses.map(value=><option key={value}>{value}</option>)}{active==='Financeiro'&&<><option>A receber</option><option>A pagar</option></>}</select></label><span className="muted-cell">{result.total.toLocaleString('pt-BR')} registros</span></div>
      {active==='Pedidos'&&filtersOpen&&<div className="card order-filter-panel"><strong>Filtrar pedidos</strong><div className="order-filter-fields"><label>Vendedor<input value={sellerFilter} onChange={event=>setSellerFilter(event.target.value)} placeholder="Nome do vendedor"/></label><label>Data inicial<input type="date" value={dateFrom} onChange={event=>setDateFrom(event.target.value)}/></label><label>Data final<input type="date" value={dateTo} onChange={event=>setDateTo(event.target.value)}/></label><button className="btn btn-secondary" onClick={()=>{setSellerFilter('');setDateFrom('');setDateTo('');setStatus('Todos');setSearch('');}}><X size={14}/> Limpar filtros</button></div></div>}
      {active==='Pedidos'&&<div className="order-summary-strip"><span><b>{result.total.toLocaleString('pt-BR')}</b> pedidos encontrados</span><span><b>{selectedRows.length}</b> selecionados</span><span>Total selecionado <b>{money(selectedTotal)}</b></span></div>}
      {error&&<div className="integration-error">{error}</div>}
      {!error&&<div className="card-sub erp-sync-note">{result.lastSyncedAt?`Dados do Bling atualizados em ${new Date(result.lastSyncedAt).toLocaleString('pt-BR')}.`:'Aguardando a primeira sincronização do Bling.'}</div>}
      <div className="table-wrap"><table><thead><tr>{active==='Pedidos'&&<th><input type="checkbox" aria-label="Selecionar todos desta página" checked={result.data.length>0&&selected.length===result.data.length} onChange={event=>setSelected(event.target.checked?result.data.map(row=>String(row.id)):[])}/></th>}{columns.map(([, title])=><th key={title}>{title.toUpperCase()}</th>)}</tr></thead><tbody>{result.data.map((row,index)=><tr key={`${row.id||index}`}>{active==='Pedidos'&&<td><input type="checkbox" aria-label={`Selecionar pedido ${row.number||row.id}`} checked={selected.includes(String(row.id))} onChange={event=>setSelected(current=>event.target.checked?[...current,String(row.id)]:current.filter(id=>id!==String(row.id)))}/></td>}{columns.map(([key])=><td key={key}>{key==='status'?<span className="badge gray">{printable(row[key])}</span>:display(key,row[key])}</td>)}</tr>)}</tbody></table>{!busy&&!error&&!result.data.length&&<div className="empty-state">Nenhum registro corresponde à busca.</div>}{busy&&<div className="empty-state"><RefreshCw size={15} className="spin"/> Carregando dados sincronizados…</div>}</div>
      <div className="erp-pagination"><span>{result.total?`Página ${page} de ${maxPage}`:'Sem registros'}</span><div><button className="btn btn-secondary" disabled={page<=1||busy} onClick={()=>setPage(value=>value-1)}>Anterior</button><button className="btn btn-secondary" disabled={page>=maxPage||busy} onClick={()=>setPage(value=>value+1)}>Próxima</button></div></div>
    </div>
  </div>;
}
