import React, { useState } from 'react';
import { ArrowLeft, Mail, Plus, Search, ShieldCheck, UserRound, Users } from 'lucide-react';

const roles = ['Vendedor', 'Gerente comercial', 'Administrador'];

export default function Collaborators({ members, onSave, onBack, onNotice, demo=false }) {
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', role: 'Vendedor', password: '' });
  const [error, setError] = useState('');
  const save = async (event) => {
    event.preventDefault();
    if (members.some(member => member.email.toLowerCase() === form.email.trim().toLowerCase())) {
      setError('Já existe um colaborador com este e-mail.');
      return;
    }
    try {
      await onSave({ id: Date.now(), name: form.name.trim(), email: form.email.trim(), role: form.role, password: form.password, active: true, createdAt: new Date().toISOString() });
      setForm({ name: '', email: '', role: 'Vendedor', password: '' });
      setError(''); setShowForm(false); onNotice('Colaborador cadastrado com sucesso');
    } catch (err) { setError(err.message || 'Não foi possível cadastrar o colaborador.'); }
  };
  const visible = members.filter(member => `${member.name} ${member.email} ${member.role}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="generic-page"><div className="generic-toolbar"><div><h2>Equipe e acessos</h2><p>Cadastre colaboradores e defina o nível de acesso ao CRM.</p></div><div className="registration-actions"><button className="btn btn-secondary" onClick={onBack}><ArrowLeft size={15}/> Voltar à equipe</button><button className="btn btn-primary" onClick={()=>setShowForm(!showForm)}><Plus size={16}/> Novo colaborador</button></div></div>{demo&&<div className="demo-banner">Demonstração: cadastros ficam neste navegador. Para criar contas que entram de outros computadores, configure o backend e o MongoDB.</div>}
    {showForm&&<form className="card collaborator-form" onSubmit={save}><div className="card-title">Criar acesso de colaborador</div><p className="card-sub">O e-mail será usado como identificação de acesso.</p><div className="form-row"><label>Nome completo<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Nome do colaborador"/></label><label>E-mail corporativo<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="nome@formis.com.br"/></label></div><div className="form-row"><label>Nível de acesso<select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>{roles.map(role=><option key={role}>{role}</option>)}</select></label><label>Senha inicial<input required minLength={8} type="password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="Mínimo de 8 caracteres"/></label></div>{error&&<p className="form-error">{error}</p>}<div className="modal-actions"><button type="button" className="btn btn-secondary" onClick={()=>setShowForm(false)}>Cancelar</button><button className="btn btn-primary"><UserRound size={15}/> Criar colaborador</button></div></form>}
    <div className="card collaborators-card"><div className="collaborators-toolbar"><div><div className="card-title">Colaboradores cadastrados</div><div className="card-sub">{members.length} pessoas com acesso ao sistema</div></div><label className="lead-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar colaborador"/></label></div><div className="table-wrap"><table><thead><tr><th>COLABORADOR</th><th>E-MAIL</th><th>NÍVEL DE ACESSO</th><th>STATUS</th></tr></thead><tbody>{visible.map(member=><tr key={member.id}><td><div className="contact-cell"><span className="avatar">{member.name.split(' ').slice(0,2).map(part=>part[0]).join('').toUpperCase()}</span><span><strong>{member.name}</strong><small>Desde {new Date(member.createdAt || Date.now()).toLocaleDateString('pt-BR')}</small></span></div></td><td>{member.email}</td><td><span className="role-pill"><ShieldCheck size={13}/>{member.role}</span></td><td><span className="active-pill"><i/>Ativo</span></td></tr>)}</tbody></table>{visible.length===0&&<div className="empty-state">Nenhum colaborador corresponde à busca.</div>}</div></div>
    <div className="access-note"><ShieldCheck size={16}/><span><strong>Permissões por perfil</strong> — Administradores gerenciam configurações e equipe; gerentes acompanham a operação; vendedores acessam os próprios leads.</span></div>
  </div>;
}
