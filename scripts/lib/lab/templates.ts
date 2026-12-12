// Ready-made labs. Each one is only a model: the core knows nothing of FGA or states. The AI starts from a template
// (moki_lab_create { template }) and changes it with patches, or writes its own model.
import type { LabModel, Relation } from './model.ts';

const rel = (type: string, source: string, target: string, extra: Partial<Relation> = {}): Relation =>
  ({ id: `${source}${extra.sourceRelation ? `.${extra.sourceRelation}` : ''}-${type}-${target}`, type, source, target, ...extra });
const grant = (type: string, group: string, target: string) => rel(type, group, target, { sourceRelation: 'member' });
const direct = 'direct' as const;

// Spec 10.2: users in groups, groups with roles on folders, documents inherit from their folder, a block excludes.
function fga(): LabModel {
  return {
    schemaVersion: 1, adapter: 'authorization',
    title: 'Herança de permissões (FGA)',
    description: 'Usuários em grupos, grupos com papéis nas pastas, documentos herdam da pasta. Administração implica edição e leitura; bloqueio exclui.',
    entityTypes: [
      { id: 'user', label: 'Usuário', color: '#628CC5', icon: 'user' },
      { id: 'group', label: 'Grupo', color: '#9876BD', icon: 'users' },
      { id: 'folder', label: 'Pasta', color: '#C8A259', icon: 'folder' },
      { id: 'document', label: 'Documento', color: '#51936E', icon: 'file' },
    ],
    relationTypes: [
      { id: 'member', label: 'membro', source: ['user', 'group'], target: ['group'], sourceRelation: ['member'], color: '#9876BD', style: 'dashed' },
      { id: 'admin', label: 'admin', source: ['user', 'group'], target: ['folder', 'document'], sourceRelation: ['member'], color: '#C56B6B' },
      { id: 'editor', label: 'editor', source: ['user', 'group'], target: ['folder', 'document'], sourceRelation: ['member'], color: '#628CC5' },
      { id: 'viewer', label: 'leitor', source: ['user', 'group'], target: ['folder', 'document'], sourceRelation: ['member'], color: '#51936E' },
      { id: 'parent', label: 'contém', source: ['folder'], target: ['document'], color: '#C8A259' },
      { id: 'blocked', label: 'bloqueado', source: ['user'], target: ['document'], style: 'dashed', color: '#C56B6B' },
    ],
    entities: [
      ...[['luffy', 'Luffy'], ['zoro', 'Zoro'], ['nami', 'Nami'], ['robin', 'Robin'], ['sanji', 'Sanji']].map(([id, label]) => ({ id, type: 'user', label })),
      ...[['admins', 'Admins'], ['devs', 'Devs'], ['financas', 'Finanças'], ['auditores', 'Auditores']].map(([id, label]) => ({ id, type: 'group', label })),
      { id: 'projetos', type: 'folder', label: 'Projetos' }, { id: 'financeiro', type: 'folder', label: 'Financeiro' },
      ...['A', 'B', 'C', 'D'].map((x) => ({ id: `doc_${x.toLowerCase()}`, type: 'document', label: `Documento ${x}` })),
    ],
    relations: [
      rel('member', 'luffy', 'admins'), rel('member', 'zoro', 'devs'), rel('member', 'zoro', 'auditores'),
      rel('member', 'nami', 'financas'), rel('member', 'robin', 'auditores'),
      grant('admin', 'admins', 'projetos'), grant('admin', 'admins', 'financeiro'),
      grant('editor', 'devs', 'projetos'), grant('editor', 'financas', 'financeiro'),
      grant('viewer', 'auditores', 'projetos'), grant('viewer', 'auditores', 'doc_c'),
      rel('viewer', 'sanji', 'doc_b'),
      rel('parent', 'projetos', 'doc_a'), rel('parent', 'projetos', 'doc_b'), rel('parent', 'financeiro', 'doc_c'), rel('parent', 'financeiro', 'doc_d'),
    ],
    rules: { types: {
      folder: { admin: direct, editor: { union: [direct, { computed: 'admin' }] }, viewer: { union: [direct, { computed: 'editor' }] } },
      document: {
        admin: { union: [direct, { from: 'parent', relation: 'admin' }] },
        editor: { union: [direct, { computed: 'admin' }, { from: 'parent', relation: 'editor' }] },
        viewer: { union: [direct, { computed: 'editor' }, { from: 'parent', relation: 'viewer' }] },
        can_admin: { exclusion: [{ computed: 'admin' }, { computed: 'blocked' }] },
        can_edit: { exclusion: [{ computed: 'editor' }, { computed: 'blocked' }] },
        can_view: { exclusion: [{ computed: 'viewer' }, { computed: 'blocked' }] },
      },
    } },
    views: [
      { id: 'graph', kind: 'graph', label: 'Grafo', layers: ['user', 'group', 'folder', 'document'], direction: 'right' },
      { id: 'access', kind: 'matrix', label: 'Matriz de acesso', rows: 'user', columns: 'document', metric: ['can_admin', 'can_edit', 'can_view'], display: 'first', groupBy: 'parent',
        labels: { can_admin: 'Admin', can_edit: 'Editor', can_view: 'Leitor' } },
    ],
  };
}

// Spec 11: Rascunho → Revisão → Publicado, publishing needs the "aprovado" guard.
function states(): LabModel {
  const t = (source: string, event: string, target: string, guard?: string) => rel('transition', source, target, { id: `${source}-${event}`, props: { event, ...(guard ? { guard } : {}) } });
  return {
    schemaVersion: 1, adapter: 'state-machine',
    title: 'Publicação com aprovação',
    description: 'Rascunho → Revisão → Publicado. Publicar exige a guarda aprovado.',
    entityTypes: [{ id: 'state', label: 'Estado', color: '#628CC5' }, { id: 'event', label: 'Evento', color: '#C8A259' }],
    relationTypes: [{ id: 'transition', label: 'transição', source: ['state'], target: ['state'], color: '#628CC5' }],
    entities: [
      { id: 'rascunho', type: 'state', label: 'Rascunho' }, { id: 'revisao', type: 'state', label: 'Revisão' }, { id: 'publicado', type: 'state', label: 'Publicado' },
      { id: 'enviar', type: 'event', label: 'enviar' }, { id: 'publicar', type: 'event', label: 'publicar' }, { id: 'devolver', type: 'event', label: 'devolver' },
    ],
    relations: [t('rascunho', 'enviar', 'revisao'), t('revisao', 'publicar', 'publicado', 'aprovado'), t('revisao', 'devolver', 'rascunho')],
    rules: { context: { aprovado: false } },
    views: [
      { id: 'graph', kind: 'graph', label: 'Grafo', layers: ['state'], direction: 'right' },
      { id: 'transitions', kind: 'matrix', label: 'Transições', rows: 'state', columns: 'event', metric: ['transition'] },
    ],
  };
}

export const TEMPLATES: Record<string, { label: string; model: () => LabModel }> = {
  fga: { label: 'Autorização: herança de permissões (FGA)', model: fga },
  'state-machine': { label: 'Máquina de estados: publicação com aprovação', model: states },
};
